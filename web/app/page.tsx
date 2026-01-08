'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Simulation, type Preset } from '@/lib/simulation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Kbd } from '@/components/ui/kbd';
import { Play, Pause, RotateCcw, Info } from 'lucide-react';

const DEFAULT_BODY_COUNT = 100;
const DEFAULT_THETA = 0.5;
const DEFAULT_SPEED = 1.0;
const DEFAULT_PRESET: Preset = 'galaxy';

export default function SimulationPage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const simulationRef = useRef<Simulation | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const canvasSizeRef = useRef({ width: 0, height: 0, dpr: 1 });
    const lastFpsUpdateRef = useRef(0);
    
    const [isRunning, setIsRunning] = useState(false);
    const [fps, setFps] = useState(0);
    const [bodyCount, setBodyCount] = useState(DEFAULT_BODY_COUNT);
    const [currentPreset, setCurrentPreset] = useState<Preset>(DEFAULT_PRESET);
    const [theta, setTheta] = useState(DEFAULT_THETA);
    const [speedMultiplier, setSpeedMultiplier] = useState(DEFAULT_SPEED);
    const [showHelp, setShowHelp] = useState(false);
    const [showQuadtree, setShowQuadtree] = useState(false);
    const [showTrails, setShowTrails] = useState(true);
    const [showMetrics, setShowMetrics] = useState(false);
    
    useEffect(() => {
        simulationRef.current = new Simulation();
        simulationRef.current.initializePreset(DEFAULT_PRESET, DEFAULT_BODY_COUNT);
        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, []);

    const render = useCallback(() => {
        const canvas = canvasRef.current;
        const simulation = simulationRef.current;
        if (!canvas || !simulation) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const { width, height, dpr } = canvasSizeRef.current;
        if (width === 0 || height === 0) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        const scaleX = width / (simulation.domainMax - simulation.domainMin);
        const scaleY = height / (simulation.domainMax - simulation.domainMin);

        if (showQuadtree && simulation.quadtree) {
            const nodes = simulation.quadtree.getAllNodes();
            ctx.strokeStyle = 'hsl(var(--primary) / 0.3)';
            ctx.lineWidth = 1;
            
            for (const node of nodes) {
                const x1 = (node.xMin - simulation.domainMin) * scaleX;
                const y1 = height - (node.yMax - simulation.domainMin) * scaleY;
                const x2 = (node.xMax - simulation.domainMin) * scaleX;
                const y2 = height - (node.yMin - simulation.domainMin) * scaleY;
                
                ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
                
                if (!node.isLeaf && node.totalMass > 0) {
                    const cx = (node.centerX - simulation.domainMin) * scaleX;
                    const cy = height - (node.centerY - simulation.domainMin) * scaleY;
                    ctx.fillStyle = 'hsl(var(--destructive) / 0.6)';
                    ctx.beginPath();
                    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        if (showTrails) {
            for (const body of simulation.bodies) {
                if (body.lost || body.trail.length < 2) continue;
                
                const massNormalized = Math.min(1, body.mass / 0.2);
                const hue = 200 + massNormalized * 60;
                
                ctx.strokeStyle = `hsla(${hue}, 70%, 60%, 0.4)`;
                ctx.lineWidth = 1.5;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                
                for (let i = 1; i < body.trail.length; i++) {
                    const prev = body.trail[i - 1];
                    const point = body.trail[i];
                    const alpha = (i / body.trail.length) * 0.6;
                    ctx.strokeStyle = `hsla(${hue}, 70%, 60%, ${alpha})`;
                    ctx.beginPath();
                    ctx.moveTo(
                        (prev.x - simulation.domainMin) * scaleX,
                        height - (prev.y - simulation.domainMin) * scaleY
                    );
                    ctx.lineTo(
                        (point.x - simulation.domainMin) * scaleX,
                        height - (point.y - simulation.domainMin) * scaleY
                    );
                    ctx.stroke();
                }
            }
        }

        for (const body of simulation.bodies) {
            if (body.lost) continue;
            
            const x = (body.x - simulation.domainMin) * scaleX;
            const y = height - (body.y - simulation.domainMin) * scaleY;
            
            const baseRadius = Math.max(2, Math.log(body.mass * 100 + 1) * 2.5);
            
            const massNormalized = Math.min(1, body.mass / 0.2);
            const hue = 200 + massNormalized * 60;
            const saturation = 70 + massNormalized * 20;
            const lightness = 50 + massNormalized * 20;
            
            const glowRadius = baseRadius * 3.5;
            const gradient = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
            gradient.addColorStop(0, `hsla(${hue}, ${saturation}%, ${lightness}%, 0.9)`);
            gradient.addColorStop(0.2, `hsla(${hue}, ${saturation}%, ${lightness - 5}%, 0.6)`);
            gradient.addColorStop(0.5, `hsla(${hue}, ${saturation}%, ${lightness - 15}%, 0.3)`);
            gradient.addColorStop(0.8, `hsla(${hue}, ${saturation}%, ${lightness - 25}%, 0.1)`);
            gradient.addColorStop(1, `hsla(${hue}, ${saturation}%, ${lightness - 30}%, 0)`);
            
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = `hsl(${hue}, ${saturation + 15}%, ${lightness + 25}%)`;
            ctx.beginPath();
            ctx.arc(x, y, baseRadius, 0, Math.PI * 2);
            ctx.fill();
            
            if (body.mass > 0.05) {
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(x, y, baseRadius * 0.35, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }, [showQuadtree, showTrails]);

    const animate = useCallback(() => {
        const simulation = simulationRef.current;
        if (!simulation || !isRunning) return;

        const startTime = performance.now();
        
        simulation.step();
        render();
        
        const now = performance.now();
        const frameTime = now - startTime;
        if (now - lastFpsUpdateRef.current > 250) {
            setFps(Math.round(1000 / frameTime));
            lastFpsUpdateRef.current = now;
        }
        
        animationFrameRef.current = requestAnimationFrame(animate);
    }, [isRunning, render]);

    useEffect(() => {
        if (isRunning) {
            animate();
        } else if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
        }
        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [isRunning, animate]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const resizeCanvas = () => {
            const dpr = window.devicePixelRatio || 1;
            const width = window.innerWidth;
            const height = window.innerHeight;

            canvasSizeRef.current = { width, height, dpr };
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            render();
        };

        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
        return () => window.removeEventListener('resize', resizeCanvas);
    }, [render]);

    useEffect(() => {
        if (simulationRef.current) {
            simulationRef.current.theta = theta;
            simulationRef.current.speedMultiplier = speedMultiplier;
        }
    }, [theta, speedMultiplier]);

    useEffect(() => {
        const handleKeyPress = (e: KeyboardEvent) => {
            if (e.code === 'Space') {
                e.preventDefault();
                setIsRunning(prev => !prev);
            } else if (e.code === 'KeyR') {
                e.preventDefault();
                handleReset();
            } else if (e.code === 'KeyQ') {
                e.preventDefault();
                setShowQuadtree(prev => !prev);
            } else if (e.code === 'KeyT') {
                e.preventDefault();
                setShowTrails(prev => !prev);
            }
        };

        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [currentPreset, bodyCount]);

    const handleReset = () => {
        const simulation = simulationRef.current;
        if (!simulation) return;
        
        setIsRunning(false);
        setBodyCount(DEFAULT_BODY_COUNT);
        setTheta(DEFAULT_THETA);
        setSpeedMultiplier(DEFAULT_SPEED);
        setCurrentPreset(DEFAULT_PRESET);
        simulation.initializePreset(DEFAULT_PRESET, DEFAULT_BODY_COUNT);
        render();
    };

    const handlePresetChange = (preset: Preset) => {
        setCurrentPreset(preset);
        const simulation = simulationRef.current;
        if (!simulation) return;
        
        setIsRunning(false);
        simulation.initializePreset(preset, bodyCount);
        render();
    };

    const handleBodyCountChange = (value: number[]) => {
        const count = value[0];
        setBodyCount(count);
        const simulation = simulationRef.current;
        if (!simulation) return;
        
        setIsRunning(false);
        simulation.initializePreset(currentPreset, count);
        render();
    };

    const activeBodies = simulationRef.current?.getActiveBodies() || 0;
    const stepCount = simulationRef.current?.stepCount || 0;
    const treeDepth = simulationRef.current?.quadtree ? simulationRef.current.quadtree.getDepth() : 0;
    const stepMs = simulationRef.current?.lastCalcTime || 0;

    return (
        <div className="relative w-full h-screen bg-background overflow-hidden">
            <canvas
                ref={canvasRef}
                className="absolute inset-0"
            />

            <div className="absolute top-4 left-4 flex gap-2">
                <Badge variant="secondary" className="backdrop-blur-sm">
                    FPS: {fps}
                </Badge>
                <Badge variant="secondary" className="backdrop-blur-sm">
                    Bodies: {activeBodies}
                </Badge>
                <Badge variant="secondary" className="backdrop-blur-sm">
                    Steps: {stepCount}
                </Badge>
                {showMetrics && (
                    <>
                        <Badge variant="secondary" className="backdrop-blur-sm">
                            Depth: {treeDepth}
                        </Badge>
                        <Badge variant="secondary" className="backdrop-blur-sm">
                            Step: {stepMs.toFixed(2)}ms
                        </Badge>
                    </>
                )}
            </div>

            <Button
                variant="outline"
                size="icon"
                className="absolute top-4 right-4 backdrop-blur-sm"
                onClick={() => setShowHelp(!showHelp)}
            >
                <Info className="h-4 w-4" />
            </Button>

            {showHelp && (
                <Card className="absolute top-16 right-4 p-4 backdrop-blur-md text-sm max-w-xs">
                    <h3 className="font-bold mb-2">Keyboard Shortcuts</h3>
                    <ul className="space-y-2">
                        <li className="flex items-center gap-2"><Kbd>Space</Kbd> Play/Pause</li>
                        <li className="flex items-center gap-2"><Kbd>R</Kbd> Reset</li>
                        <li className="flex items-center gap-2"><Kbd>Q</Kbd> Toggle Quadtree</li>
                        <li className="flex items-center gap-2"><Kbd>T</Kbd> Toggle Trails</li>
                    </ul>
                </Card>
            )}

            <Card className="absolute bottom-6 left-1/2 -translate-x-1/2 p-6 backdrop-blur-md min-w-[700px]">
                <div className="space-y-4">
                    <div className="flex items-center gap-4">
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="icon"
                                onClick={() => setIsRunning(!isRunning)}
                            >
                                {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                            </Button>
                            <Button
                                variant="outline"
                                size="icon"
                                onClick={handleReset}
                            >
                                <RotateCcw className="h-4 w-4" />
                            </Button>
                        </div>

                    <div className="flex-1">
                        <Select value={currentPreset} onValueChange={(v) => handlePresetChange(v as Preset)}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="galaxy">Spiral Galaxy</SelectItem>
                                <SelectItem value="binary">Binary Stars</SelectItem>
                                <SelectItem value="solar">Solar System</SelectItem>
                                <SelectItem value="collision">Galaxy Collision</SelectItem>
                                <SelectItem value="cluster">Star Cluster</SelectItem>
                                <SelectItem value="random">Random</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                        <div className="flex gap-2">
                            <Button
                                variant={showQuadtree ? "default" : "outline"}
                                size="sm"
                                onClick={() => setShowQuadtree(!showQuadtree)}
                            >
                                Quadtree
                            </Button>
                            <Button
                                variant={showTrails ? "default" : "outline"}
                                size="sm"
                                onClick={() => setShowTrails(!showTrails)}
                            >
                                Trails
                            </Button>
                            <Button
                                variant={showMetrics ? "default" : "outline"}
                                size="sm"
                                onClick={() => setShowMetrics(!showMetrics)}
                            >
                                Metrics
                            </Button>
                        </div>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-4">
                        <div className="space-y-2 text-sm">
                            <label className="text-xs text-muted-foreground">Bodies: {bodyCount}</label>
                            <Slider
                                value={[bodyCount]}
                                onValueChange={handleBodyCountChange}
                                min={10}
                                max={500}
                                step={10}
                                className="mt-1"
                            />
                        </div>

                        <div className="space-y-2 text-sm">
                            <label className="text-xs text-muted-foreground">Speed: {speedMultiplier.toFixed(1)}x</label>
                            <Slider
                                value={[speedMultiplier]}
                                onValueChange={(v) => setSpeedMultiplier(v[0])}
                                min={0.1}
                                max={3}
                                step={0.1}
                                className="mt-1"
                            />
                        </div>

                        <div className="space-y-2 text-sm">
                            <label className="text-xs text-muted-foreground">Theta: {theta.toFixed(2)}</label>
                            <Slider
                                value={[theta]}
                                onValueChange={(v) => setTheta(v[0])}
                                min={0}
                                max={1}
                                step={0.05}
                                className="mt-1"
                            />
                        </div>
                    </div>

                    <div className="text-xs text-muted-foreground">
                        Tip: 200–400 bodies keeps it smooth on most laptops.
                    </div>
                </div>
            </Card>

            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
                {!isRunning && simulationRef.current?.stepCount === 0 && (
                    <h1 className="text-4xl font-bold text-muted-foreground/30 text-center">
                        Barnes-Hut N-Body Simulation
                    </h1>
                )}
            </div>
        </div>
    );
}
