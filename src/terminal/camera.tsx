"use client";

import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";

prepareZXingModule({ overrides: { locateFile: () => "/wasm/zxing_reader.wasm" } });

const LOOK_EVERY_MS = 120;
const GONE_AFTER_MS = 1200;

type CameraState = "starting" | "running" | "denied" | "none" | "failed";

function problem(error: unknown): CameraState {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "denied";
  return name === "NotFoundError" || name === "OverconstrainedError" ? "none" : "failed";
}

/** Reads codes continuously. A code counts once until it has left the picture. */
export default function Camera({ onCode }: { onCode: (text: string) => void }) {
  const t = useTranslations("station.camera");
  const video = useRef<HTMLVideoElement>(null);
  const report = useEffectEvent(onCode);
  const [state, setState] = useState<CameraState>("starting");

  useEffect(() => {
    let closed = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const seen = new Map<string, number>();
    const detector = new BarcodeDetector({ formats: ["qr_code", "code_128"] });

    const look = async () => {
      if (closed || !video.current) return;
      const found = await detector.detect(video.current).catch(() => []);
      const now = Date.now();
      for (const { rawValue } of found) {
        const isNew = now - (seen.get(rawValue) ?? 0) > GONE_AFTER_MS;
        seen.set(rawValue, now);
        if (isNew && !closed) report(rawValue);
      }
      timer = setTimeout(look, LOOK_EVERY_MS);
    };
    const start = async () => {
      if (!navigator.mediaDevices) return setState("none");
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      });
      if (closed || !video.current) return stop();
      video.current.srcObject = stream;
      await video.current.play();
      setState("running");
      void look();
    };
    const stop = () => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
    start().catch((error) => !closed && setState(problem(error)));
    return () => {
      closed = true;
      clearTimeout(timer);
      stop();
    };
  }, []);

  return (
    <div className="relative h-56 overflow-hidden rounded bg-ink text-on-steel">
      <video ref={video} muted playsInline className="size-full object-cover" />
      {state === "running" ? (
        <>
          <div aria-hidden="true" className="absolute inset-x-[22%] inset-y-6 border-4 border-wait-fill" />
          <p className="absolute inset-x-0 bottom-0 bg-ink/80 px-3 py-1.5 text-center font-semibold">
            {t("aim")}
          </p>
        </>
      ) : (
        <p
          role="status"
          className="absolute inset-0 flex items-center justify-center p-6 text-center text-lg"
        >
          {t(state)}
        </p>
      )}
    </div>
  );
}
