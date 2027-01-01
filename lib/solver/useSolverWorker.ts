"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineView, SolveConfig } from "@/lib/solver/spot";

export type SolverStatus = "idle" | "building" | "solving" | "done" | "stopped" | "error";
export interface SolverQuality {
  expl: number; // distance from perfect play, in % of the starting pot
  ev: [number, number]; // [out of position, in position]
  iter: number;
  ms?: number;
}

/**
 * Runs the shipped worker (public/solver/solver.worker.js). One solve at a time.
 * The worker is stopped when the app is hidden: a suspended webview can't be trusted to keep it running.
 */
export function useSolverWorker() {
  const workerRef = useRef<Worker | null>(null);
  const [status, setStatus] = useState<SolverStatus>("idle");
  const [quality, setQuality] = useState<SolverQuality | null>(null);
  const [finishedWhy, setFinishedWhy] = useState<"target" | "limit" | "stopped" | null>(null);
  const [view, setView] = useState<EngineView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ nodes: number; mb: number } | null>(null);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const w = new Worker("/solver/solver.worker.js");
    w.onmessage = ({ data: m }) => {
      switch (m.t) {
        case "built":
          setInfo({ nodes: m.info.nodes, mb: m.info.mb });
          setStatus("solving");
          break;
        case "prog":
          setQuality(m.q);
          break;
        case "done":
          setQuality(m.q);
          setFinishedWhy(m.why);
          setStatus(m.why === "target" ? "done" : "stopped");
          break;
        case "view":
          setView(m.v);
          break;
        case "error":
          setError(m.msg || "The solver could not run this spot.");
          setStatus("error");
          break;
        default:
          break; // 'tick' carries only an iteration count
      }
    };
    w.onerror = () => {
      setError("The solver stopped unexpectedly.");
      setStatus("error");
    };
    workerRef.current = w;
    return w;
  }, []);

  const solve = useCallback(
    (cfg: SolveConfig) => {
      setError(null);
      setQuality(null);
      setFinishedWhy(null);
      setView(null);
      setStatus("building");
      try {
        ensureWorker().postMessage({ t: "solve", cfg, path: [] });
      } catch {
        setError("This device could not start the solver. Try closing and reopening the app.");
        setStatus("error");
      }
    },
    [ensureWorker],
  );

  const stop = useCallback(() => {
    workerRef.current?.postMessage({ t: "stop" });
  }, []);

  const viewAt = useCallback((path: number[]) => {
    workerRef.current?.postMessage({ t: "view", path });
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") workerRef.current?.postMessage({ t: "stop" });
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  return { status, quality, finishedWhy, view, error, info, solve, stop, viewAt };
}
