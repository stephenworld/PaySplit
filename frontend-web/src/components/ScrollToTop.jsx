import { useEffect } from "react";
import { useLocation } from "react-router";

function resetScrollContainers() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;

  const containers = document.querySelectorAll(
    '[data-scroll-container="main"], main',
  );
  containers.forEach((container) => {
    if (typeof container.scrollTo === "function") {
      container.scrollTo({ top: 0, left: 0, behavior: "instant" });
    } else {
      container.scrollTop = 0;
      container.scrollLeft = 0;
    }
  });
}

/**
 * Resets window and primary <main> scroll containers to the top on route pathname
 * changes, while supporting #hash anchor scrolling when present.
 */
export default function ScrollToTop({ children = null }) {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    let rafId = null;

    if (hash) {
      let decodedId = hash.slice(1);
      try {
        decodedId = decodeURIComponent(decodedId);
      } catch {
        // Keep raw fragment if malformed URI sequence
      }

      rafId = window.requestAnimationFrame(() => {
        const target = decodedId ? document.getElementById(decodedId) : null;
        if (target) {
          target.scrollIntoView({ behavior: "auto", block: "start" });
          return;
        }
        resetScrollContainers();
      });

      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }

    resetScrollContainers();
    return undefined;
  }, [pathname, hash]);

  return children;
}
