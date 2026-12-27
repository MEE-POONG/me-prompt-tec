"use client";

import { useEffect, useRef } from "react";
import Tilt from "react-parallax-tilt";
import { useMotionPreferences } from "../motion.jsx";

export function HeroMotion({ children }) {
  const image = useRef(null);
  const { pointer, reduced } = useMotionPreferences();
  useEffect(() => {
    if (reduced) return;
    let disposed = false;
    let entrance;
    import("animejs").then(({ animate }) => {
      if (disposed || !image.current) return;
      entrance = animate(image.current, { y: [12, 0], scale: [0.985, 1], duration: 680, ease: "outQuad" });
    }).catch(() => {});
    return () => {
      disposed = true;
      entrance?.revert();
    };
  }, [reduced]);

  return <div className="aix-art"><div ref={image}>
    <Tilt tiltEnable={pointer && !reduced} tiltMaxAngleX={4} tiltMaxAngleY={5}
      transitionSpeed={480} perspective={1200}>
      {children}
    </Tilt>
  </div></div>;
}
