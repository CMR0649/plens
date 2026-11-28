import { useEffect, useRef } from "react";
import { getAnalyser } from "../audio/audioContext";
import "./MasterMeter.css";

export function MasterMeter() {
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const analyser = getAnalyser();
      const fill = fillRef.current;

      if (analyser && fill) {
        const data = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(data);
        let sum = 0;

        for (const value of data) {
          const sample = (value - 128) / 128;
          sum += sample * sample;
        }

        const rms = Math.sqrt(sum / data.length);
        const level = Math.min(1, rms * 3.4);
        fill.style.width = `${level * 100}%`;
      } else if (fill) {
        fill.style.width = "0%";
      }

      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);

    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="master-meter" aria-hidden="true">
      <div ref={fillRef} className="master-meter__fill" />
    </div>
  );
}
