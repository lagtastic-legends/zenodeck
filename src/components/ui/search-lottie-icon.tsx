"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { AnimationItem } from "lottie-web";

export interface SearchLottieIconProps {
  className?: string;
  size?: number | string;
  isHovered?: boolean;
  isOpen?: boolean;
  loop?: boolean;
  autoplay?: boolean;
  onClick?: () => void;
}

export function SearchLottieIcon({
  className = "size-4",
  size,
  isHovered,
  isOpen,
  loop = false,
  autoplay = false,
  onClick,
}: SearchLottieIconProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [wantsAnimation, setWantsAnimation] = useState(Boolean(autoplay || loop));

  useEffect(() => {
    if (isHovered || isOpen || autoplay || loop) {
      setWantsAnimation(true);
    }
  }, [isHovered, isOpen, autoplay, loop]);

  useEffect(() => {
    if (!wantsAnimation) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let anim: AnimationItem | null = null;
    let isMounted = true;

    async function loadLottie() {
      if (!containerRef.current || animRef.current) return;
      try {
        const [lottieModule, dataModule] = await Promise.all([
          import("lottie-web"),
          import("@/lib/animations/search-lottie.json"),
        ]);
        const lottie = lottieModule.default || lottieModule;
        const animationData = dataModule.default || dataModule;
        if (!isMounted || !containerRef.current) return;

        anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: "svg",
          loop,
          autoplay: Boolean(autoplay || isHovered || isOpen),
          animationData,
        });

        animRef.current = anim;
        setIsLoaded(true);

        if (!autoplay && !isHovered && !isOpen) {
          anim.goToAndStop(0, true);
        }
      } catch {
        // Fall back silently to static Lucide <Search /> icon
      }
    }

    void loadLottie();

    return () => {
      isMounted = false;
      if (anim) {
        anim.destroy();
        animRef.current = null;
        setIsLoaded(false);
      }
    };
  }, [wantsAnimation, loop, autoplay, isHovered, isOpen]);

  useEffect(() => {
    if (!animRef.current || !isLoaded) return;
    if (isHovered) {
      animRef.current.setLoop(true);
      animRef.current.setDirection(1);
      animRef.current.play();
    } else if (!loop && !isOpen) {
      animRef.current.setLoop(false);
      animRef.current.goToAndStop(0, true);
    }
  }, [isHovered, isLoaded, loop, isOpen]);

  useEffect(() => {
    if (!animRef.current || !isLoaded) return;
    if (isOpen) {
      animRef.current.setLoop(false);
      animRef.current.setDirection(1);
      animRef.current.play();
    } else if (!isHovered && !loop) {
      animRef.current.goToAndStop(0, true);
    }
  }, [isOpen, isLoaded, isHovered, loop]);

  const handleMouseEnter = () => {
    setWantsAnimation(true);
    if (animRef.current && isLoaded) {
      animRef.current.setLoop(true);
      animRef.current.setDirection(1);
      animRef.current.play();
    }
  };

  const handleMouseLeave = () => {
    if (animRef.current && isLoaded && !loop && !isOpen) {
      animRef.current.setLoop(false);
      animRef.current.goToAndStop(0, true);
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      className={`relative inline-flex items-center justify-center shrink-0 leading-none overflow-hidden [&_svg]:size-full [&_svg]:overflow-visible [&_path]:!stroke-current [&_path]:!fill-none ${className}`}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden="true"
    >
      {!isLoaded && <Search className="size-full pointer-events-none" />}
    </div>
  );
}
