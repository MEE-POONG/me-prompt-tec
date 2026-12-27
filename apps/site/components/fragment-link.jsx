"use client";

import Link from "next/link";
import { useLayoutEffect } from "react";

export function FragmentLink({ href, children, ...props }) {
  return <Link href={href} prefetch={false} {...props} onNavigate={() => {
    document.getElementById(href.slice(1))?.focus({ preventScroll: true });
  }}>{children}</Link>;
}

export function ScrollToDeferredFragment() {
  useLayoutEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target || !document.getElementById("main")?.contains(target)) return;

    // The router may have handled the hash before the streamed section existed.
    const { top, bottom } = target.getBoundingClientRect();
    if (top >= window.innerHeight || bottom <= 0) target.scrollIntoView();
  }, []);

  return null;
}
