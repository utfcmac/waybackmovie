"use client";

import { useEffect, useReducer, useCallback, useRef } from "react";

interface JobState {
  stage: string;
  progress: {
    analyzing: { total: number | null; done: boolean };
    sampling: {
      totalSnapshots: number;
      selectedFrames: number;
      recordsFetched: number;
      done: boolean;
    };
    screenshotting: {
      total: number;
      captured: number;
      failed: number;
      currentTimestamp: string;
    };
    encoding: { percent: number; done: boolean };
  };
  frames: Array<{
    index: number;
    timestamp: string;
    success: boolean;
    error?: string;
  }>;
  errors: string[];
  connected: boolean;
}

type Action =
  | { type: "SET_STATE"; payload: Partial<JobState> }
  | { type: "SET_STAGE"; payload: { stage: string; progress?: JobState["progress"] } }
  | { type: "UPDATE_PROGRESS"; payload: Partial<JobState["progress"]> }
  | { type: "ADD_FRAME"; payload: JobState["frames"][0] }
  | { type: "UPDATE_FRAME"; payload: JobState["frames"][0] }
  | { type: "DELETE_FRAME"; payload: { index: number } }
  | { type: "ADD_ERROR"; payload: string }
  | { type: "SET_CONNECTED"; payload: boolean };

function reducer(state: JobState, action: Action): JobState {
  switch (action.type) {
    case "SET_STATE":
      return { ...state, ...action.payload };
    case "SET_STAGE":
      return {
        ...state,
        stage: action.payload.stage,
        progress: action.payload.progress ?? state.progress,
      };
    case "UPDATE_PROGRESS":
      return {
        ...state,
        progress: { ...state.progress, ...action.payload },
      };
    case "ADD_FRAME":
      return {
        ...state,
        frames: [...state.frames, action.payload],
      };
    case "UPDATE_FRAME":
      return {
        ...state,
        frames: state.frames.map((f) =>
          f.index === action.payload.index ? action.payload : f
        ),
      };
    case "DELETE_FRAME":
      return {
        ...state,
        frames: state.frames.filter((f) => f.index !== action.payload.index),
      };
    case "ADD_ERROR":
      return {
        ...state,
        errors: [...state.errors, action.payload],
      };
    case "SET_CONNECTED":
      return { ...state, connected: action.payload };
    default:
      return state;
  }
}

const initialState: JobState = {
  stage: "QUEUED",
  progress: {
    analyzing: { total: null, done: false },
    sampling: { totalSnapshots: 0, selectedFrames: 0, recordsFetched: 0, done: false },
    screenshotting: { total: 0, captured: 0, failed: 0, currentTimestamp: "" },
    encoding: { percent: 0, done: false },
  },
  frames: [],
  errors: [],
  connected: false,
};

export function useJobEvents(jobId: string) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const eventSourceRef = useRef<EventSource | null>(null);

  const connect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const es = new EventSource(`/api/jobs/${jobId}/events`);
    eventSourceRef.current = es;

    es.onopen = () => {
      dispatch({ type: "SET_CONNECTED", payload: true });
    };

    es.onerror = () => {
      dispatch({ type: "SET_CONNECTED", payload: false });
      // EventSource auto-reconnects
    };

    es.addEventListener("job:state", (e) => {
      const data = JSON.parse(e.data);
      dispatch({
        type: "SET_STATE",
        payload: {
          stage: data.stage,
          progress: data.progress,
        },
      });
    });

    es.addEventListener("job:stage", (e) => {
      const data = JSON.parse(e.data);
      dispatch({
        type: "SET_STAGE",
        payload: { stage: data.stage, progress: data.progress },
      });
    });

    es.addEventListener("job:progress", (e) => {
      const data = JSON.parse(e.data);
      if (data.progress) {
        dispatch({ type: "UPDATE_PROGRESS", payload: data.progress });
      }
      // Track records fetched during sampling
      if (data.recordsFetched !== undefined) {
        dispatch({
          type: "UPDATE_PROGRESS",
          payload: {
            sampling: {
              totalSnapshots: 0,
              selectedFrames: 0,
              recordsFetched: data.recordsFetched,
              done: false,
            },
          },
        });
      }
      if (data.stage) {
        dispatch({ type: "SET_STAGE", payload: { stage: data.stage, progress: data.progress } });
      }
    });

    es.addEventListener("job:frame-ready", (e) => {
      const data = JSON.parse(e.data);
      dispatch({
        type: "ADD_FRAME",
        payload: {
          index: data.index,
          timestamp: data.timestamp,
          success: true,
        },
      });
      if (data.progress) {
        dispatch({ type: "UPDATE_PROGRESS", payload: data.progress });
      }
    });

    es.addEventListener("job:frame-failed", (e) => {
      const data = JSON.parse(e.data);
      dispatch({
        type: "ADD_FRAME",
        payload: {
          index: data.index,
          timestamp: data.timestamp,
          success: false,
          error: data.error,
        },
      });
      if (data.progress) {
        dispatch({ type: "UPDATE_PROGRESS", payload: data.progress });
      }
    });

    es.addEventListener("job:error", (e) => {
      const data = JSON.parse(e.data);
      dispatch({ type: "ADD_ERROR", payload: data.error });
      dispatch({ type: "SET_STAGE", payload: { stage: "ERROR" } });
    });

    es.addEventListener("job:complete", (e) => {
      const data = JSON.parse(e.data);
      dispatch({ type: "SET_STAGE", payload: { stage: "COMPLETE", progress: data.progress } });
    });

    es.addEventListener("job:frame-updated", (e) => {
      const data = JSON.parse(e.data);
      dispatch({
        type: "UPDATE_FRAME",
        payload: {
          index: data.index,
          timestamp: data.timestamp,
          success: data.success,
          error: data.error,
        },
      });
    });

    es.addEventListener("job:frame-deleted", (e) => {
      const data = JSON.parse(e.data);
      dispatch({ type: "DELETE_FRAME", payload: { index: data.index } });
    });

    es.addEventListener("job:cancelled", () => {
      dispatch({ type: "SET_STAGE", payload: { stage: "CANCELLED" } });
    });

    return es;
  }, [jobId]);

  useEffect(() => {
    const es = connect();
    return () => {
      es.close();
    };
  }, [connect]);

  return state;
}
