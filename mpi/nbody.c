#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stddef.h>
#include <mpi.h>
#include <getopt.h>

#define G 0.0001          // Gravitational constant
#define RLIMIT 0.03       // Minimum distance limit
#define DOMAIN_MIN 0.0    // Domain boundary min
#define DOMAIN_MAX 4.0    // Domain boundary max
#define POS_EPS 1e-12


typedef struct {
    int index;
    double x, y;
    double vx, vy;
    double mass;
} Body;

typedef struct QuadNode {
    double x_min, x_max, y_min, y_max;
    double cx, cy;
    double mass;
    int is_leaf;
    int body_index;
    struct QuadNode *children[4];
} QuadNode;

int rank, size;
int n_bodies;
Body *bodies = NULL;
int *next_in_leaf = NULL;

QuadNode* create_node(double x_min, double x_max, double y_min, double y_max);
void free_tree(QuadNode *node);
void insert_body(QuadNode *node, int body_idx, Body *bodies);
void compute_mass_distribution(QuadNode *node, Body *bodies);
void compute_force(QuadNode *node, Body *body, int body_idx, double theta, double *fx, double *fy);
void update_body(Body *body, double fx, double fy, double dt);
int read_input(const char *filename, Body **bodies_ptr, int *n);
void write_output(const char *filename, Body *bodies, int n);
static void print_usage(const char *prog);

QuadNode* create_node(double x_min, double x_max, double y_min, double y_max) {
    QuadNode *node = (QuadNode*)malloc(sizeof(QuadNode));
    node->x_min = x_min;
    node->x_max = x_max;
    node->y_min = y_min;
    node->y_max = y_max;
    node->cx = 0.0;
    node->cy = 0.0;
    node->mass = 0.0;
    node->is_leaf = 1;
    node->body_index = -1;
    for (int i = 0; i < 4; i++) {
        node->children[i] = NULL;
    }
    return node;
}

void free_tree(QuadNode *node) {
    if (node == NULL) return;
    for (int i = 0; i < 4; i++) {
        if (node->children[i] != NULL) {
            free_tree(node->children[i]);
        }
    }
    free(node);
}

void insert_body(QuadNode *node, int body_idx, Body *bodies) {
    Body *body = &bodies[body_idx];
    
    if (body->mass < 0) return;
    
    // Half-open bounds avoid double-insertion on quadrant boundaries.
    if (body->x < node->x_min || body->x >= node->x_max ||
        body->y < node->y_min || body->y >= node->y_max) {
        return;
    }
    
    if (node->is_leaf) {
        if (node->body_index == -1) {
            node->body_index = body_idx;
        } else {
            Body *existing = &bodies[node->body_index];
            if (fabs(existing->x - body->x) < POS_EPS && fabs(existing->y - body->y) < POS_EPS) {
                next_in_leaf[body_idx] = node->body_index;
                node->body_index = body_idx;
                return;
            }

            int old_idx = node->body_index;
            int list_idx = old_idx;
            node->body_index = -1;
            node->is_leaf = 0;
            
            double x_mid = (node->x_min + node->x_max) / 2.0;
            double y_mid = (node->y_min + node->y_max) / 2.0;
            
            node->children[0] = create_node(node->x_min, x_mid, y_mid, node->y_max);
            node->children[1] = create_node(x_mid, node->x_max, y_mid, node->y_max);
            node->children[2] = create_node(node->x_min, x_mid, node->y_min, y_mid);
            node->children[3] = create_node(x_mid, node->x_max, node->y_min, y_mid);
            
            while (list_idx != -1) {
                int next = next_in_leaf[list_idx];
                next_in_leaf[list_idx] = -1;
                insert_body(node, list_idx, bodies);
                list_idx = next;
            }
            insert_body(node, body_idx, bodies);
        }
    } else {
        double x_mid = (node->x_min + node->x_max) / 2.0;
        double y_mid = (node->y_min + node->y_max) / 2.0;
        
        int child_idx;
        if (body->x < x_mid) {
            child_idx = (body->y >= y_mid) ? 0 : 2;
        } else {
            child_idx = (body->y >= y_mid) ? 1 : 3;
        }
        
        insert_body(node->children[child_idx], body_idx, bodies);
    }
}

void compute_mass_distribution(QuadNode *node, Body *bodies) {
    if (node == NULL) return;
    
    if (node->is_leaf) {
        if (node->body_index != -1) {
            double total_mass = 0.0;
            double cx_sum = 0.0;
            double cy_sum = 0.0;
            int idx = node->body_index;

            while (idx != -1) {
                Body *body = &bodies[idx];
                if (body->mass >= 0) {
                    total_mass += body->mass;
                    cx_sum += body->x * body->mass;
                    cy_sum += body->y * body->mass;
                }
                idx = next_in_leaf[idx];
            }

            node->mass = total_mass;
            if (total_mass > 0) {
                node->cx = cx_sum / total_mass;
                node->cy = cy_sum / total_mass;
            }
        }
    } else {
        // Aggregate child masses bottom-up to compute COM for internal nodes.
        double total_mass = 0.0;
        double cx_sum = 0.0;
        double cy_sum = 0.0;
        
        for (int i = 0; i < 4; i++) {
            if (node->children[i] != NULL) {
                compute_mass_distribution(node->children[i], bodies);
                QuadNode *child = node->children[i];
                if (child->mass > 0) {
                    total_mass += child->mass;
                    cx_sum += child->cx * child->mass;
                    cy_sum += child->cy * child->mass;
                }
            }
        }
        
        if (total_mass > 0) {
            node->mass = total_mass;
            node->cx = cx_sum / total_mass;
            node->cy = cy_sum / total_mass;
        }
    }
}

void compute_force(QuadNode *node, Body *body, int body_idx, double theta, double *fx, double *fy) {
    if (node == NULL || node->mass == 0.0) return;
    
    double dx = node->cx - body->x;
    double dy = node->cy - body->y;
    double dist_sq = dx * dx + dy * dy;
    double dist = sqrt(dist_sq);
    
    if (dist < RLIMIT) {
        dist = RLIMIT;
        dist_sq = RLIMIT * RLIMIT;
    }
    
    if (node->is_leaf) {
        int idx = node->body_index;
        while (idx != -1) {
            if (idx != body_idx) {
                Body *other = &bodies[idx];
                double odx = other->x - body->x;
                double ody = other->y - body->y;
                double odist_sq = odx * odx + ody * ody;
                double odist = sqrt(odist_sq);

                if (odist < RLIMIT) {
                    odist = RLIMIT;
                    odist_sq = RLIMIT * RLIMIT;
                }
                if (odist > 0) {
                    double f_mag = G * body->mass * other->mass / (odist * odist_sq);
                    *fx += f_mag * odx;
                    *fy += f_mag * ody;
                }
            }
            idx = next_in_leaf[idx];
        }
    } else {
        double cell_size = node->x_max - node->x_min;
        
        // MAC: approximate a cell if it is sufficiently far away.
        if (cell_size / dist < theta) {
            if (dist > 0) {
                double f_mag = G * body->mass * node->mass / (dist * dist_sq);
                *fx += f_mag * dx;
                *fy += f_mag * dy;
            }
        } else {
            for (int i = 0; i < 4; i++) {
                if (node->children[i] != NULL) {
                    compute_force(node->children[i], body, body_idx, theta, fx, fy);
                }
            }
        }
    }
}

void update_body(Body *body, double fx, double fy, double dt) {
    if (body->mass < 0) return;
    
    double ax = fx / body->mass;
    double ay = fy / body->mass;
    
    // Semi-implicit position update (velocity Verlet form without a(t+dt)).
    body->x += body->vx * dt + 0.5 * ax * dt * dt;
    body->y += body->vy * dt + 0.5 * ay * dt * dt;
    
    body->vx += ax * dt;
    body->vy += ay * dt;
    
    if (body->x < DOMAIN_MIN || body->x > DOMAIN_MAX ||
        body->y < DOMAIN_MIN || body->y > DOMAIN_MAX) {
        body->mass = -1.0;
    }
}

int read_input(const char *filename, Body **bodies_ptr, int *n) {
    FILE *fp = fopen(filename, "r");
    if (!fp) {
        fprintf(stderr, "Error: Cannot open input file %s\n", filename);
        return -1;
    }
    
    if (fscanf(fp, "%d", n) != 1) {
        fprintf(stderr, "Error: Failed to read number of bodies\n");
        fclose(fp);
        return -1;
    }
    
    *bodies_ptr = (Body*)malloc((*n) * sizeof(Body));
    if (!*bodies_ptr) {
        fprintf(stderr, "Error: Memory allocation failed\n");
        fclose(fp);
        return -1;
    }
    
    for (int i = 0; i < *n; i++) {
        Body *b = &(*bodies_ptr)[i];
        if (fscanf(fp, "%d %lf %lf %lf %lf %lf",
                   &b->index, &b->x, &b->y, &b->mass, &b->vx, &b->vy) != 6) {
            fprintf(stderr, "Error: Failed to read body %d\n", i);
            free(*bodies_ptr);
            fclose(fp);
            return -1;
        }
    }
    
    fclose(fp);
    return 0;
}

void write_output(const char *filename, Body *bodies, int n) {
    FILE *fp = fopen(filename, "w");
    if (!fp) {
        fprintf(stderr, "Error: Cannot open output file %s\n", filename);
        return;
    }
    
    int active_count = 0;
    for (int i = 0; i < n; i++) {
        if (bodies[i].mass > 0) active_count++;
    }

    fprintf(fp, "%d\n", active_count);
    for (int i = 0; i < n; i++) {
        Body *b = &bodies[i];
        if (b->mass <= 0) continue;
        fprintf(fp, "%d\t%.6e\t%.6e\t%.6e\t%.6e\t%.6e\n",
                b->index, b->x, b->y, b->mass, b->vx, b->vy);
    }
    
    fclose(fp);
}


int main(int argc, char *argv[]) {
    char *input_file = NULL;
    char *output_file = NULL;
    int steps = 0;
    double theta = 0.5;
    double dt = 0.005;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            print_usage(argv[0]);
            return 0;
        }
    }
    
    int opt;
    while ((opt = getopt(argc, argv, "i:o:s:t:d:h")) != -1) {
        switch (opt) {
            case 'i': input_file = optarg; break;
            case 'o': output_file = optarg; break;
            case 's': steps = atoi(optarg); break;
            case 't': theta = atof(optarg); break;
            case 'd': dt = atof(optarg); break;
            case 'h':
                print_usage(argv[0]);
                return 0;
            default:
                print_usage(argv[0]);
                return 1;
        }
    }
    
    if (!input_file || !output_file || steps <= 0) {
        fprintf(stderr, "Error: Missing required arguments\n");
        fprintf(stderr, "Usage: %s -i input -o output -s steps -t theta -d dt\n", argv[0]);
        return 1;
    }

    MPI_Init(&argc, &argv);
    MPI_Comm_rank(MPI_COMM_WORLD, &rank);
    MPI_Comm_size(MPI_COMM_WORLD, &size);
    
    double start_time = MPI_Wtime();
    
    if (rank == 0) {
        if (read_input(input_file, &bodies, &n_bodies) != 0) {
            MPI_Abort(MPI_COMM_WORLD, 1);
        }
    }

    MPI_Bcast(&n_bodies, 1, MPI_INT, 0, MPI_COMM_WORLD);
    
    if (rank != 0) {
        bodies = (Body*)malloc(n_bodies * sizeof(Body));
    }
    
    MPI_Datatype MPI_BODY;
    int blocklengths[2] = {1, 5};
    MPI_Aint displacements[2];
    MPI_Datatype types[2] = {MPI_INT, MPI_DOUBLE};
    
    displacements[0] = offsetof(Body, index);
    displacements[1] = offsetof(Body, x);
    
    MPI_Type_create_struct(2, blocklengths, displacements, types, &MPI_BODY);
    MPI_Type_commit(&MPI_BODY);

    next_in_leaf = (int*)malloc(n_bodies * sizeof(int));
    if (!next_in_leaf) {
        fprintf(stderr, "Error: Memory allocation failed\n");
        MPI_Abort(MPI_COMM_WORLD, 1);
    }

    for (int step = 0; step < steps; step++) {
        for (int i = 0; i < n_bodies; i++) {
            next_in_leaf[i] = -1;
        }
        MPI_Bcast(bodies, n_bodies, MPI_BODY, 0, MPI_COMM_WORLD);
        
        QuadNode *root = create_node(DOMAIN_MIN, DOMAIN_MAX, DOMAIN_MIN, DOMAIN_MAX);
        for (int i = 0; i < n_bodies; i++) {
            insert_body(root, i, bodies);
        }
        compute_mass_distribution(root, bodies);

        int bodies_per_proc = n_bodies / size;
        int start_idx = rank * bodies_per_proc;
        int end_idx = (rank == size - 1) ? n_bodies : start_idx + bodies_per_proc;
        
        double *forces = (double*)calloc(2 * n_bodies, sizeof(double));
        
        for (int i = start_idx; i < end_idx; i++) {
            if (bodies[i].mass > 0) {
                double fx = 0.0, fy = 0.0;
                compute_force(root, &bodies[i], i, theta, &fx, &fy);
                forces[2*i] = fx;
                forces[2*i+1] = fy;
            }
        }
        
        if (rank == 0) {
            MPI_Reduce(MPI_IN_PLACE, forces, 2 * n_bodies, MPI_DOUBLE, MPI_SUM, 0, MPI_COMM_WORLD);
        } else {
            MPI_Reduce(forces, forces, 2 * n_bodies, MPI_DOUBLE, MPI_SUM, 0, MPI_COMM_WORLD);
        }
        
        if (rank == 0) {
            for (int i = 0; i < n_bodies; i++) {
                update_body(&bodies[i], forces[2*i], forces[2*i+1], dt);
            }
        }
        
        free(forces);
        free_tree(root);
    }
    
    double end_time = MPI_Wtime();
    
    if (rank == 0) {
        write_output(output_file, bodies, n_bodies);
        printf("%.6f\n", end_time - start_time);

    }
    
    MPI_Type_free(&MPI_BODY);
    free(next_in_leaf);
    free(bodies);
    MPI_Finalize();
    
    return 0;
}

static void print_usage(const char *prog) {
    fprintf(stderr,
            "Usage: %s -i input -o output -s steps -t theta -d dt\\n"
            "  -i <file>   input file\\n"
            "  -o <file>   output file\\n"
            "  -s <int>    steps\\n"
            "  -t <float>  theta (MAC threshold)\\n"
            "  -d <float>  dt timestep\\n",
            prog);
}
