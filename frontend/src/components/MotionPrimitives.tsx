import type { MouseEvent, ReactNode } from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
  type Variants,
} from "framer-motion";
import { ArrowUpRight, ArrowDownRight, type LucideIcon } from "lucide-react";

export const SNAPPY_EASE = [0.2, 0, 0, 1] as const;

export const SPRING_PILL = {
  type: "spring" as const,
  stiffness: 680,
  damping: 42,
  mass: 0.45,
};

const bentoContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.015,
      delayChildren: 0,
    },
  },
};

const bentoItemVariants: Variants = {
  hidden: { opacity: 0, y: 5 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.12, ease: SNAPPY_EASE },
  },
};

export function AppMotionRoot({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function TabPanelTransition({
  activeKey,
  children,
}: {
  activeKey: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      key={activeKey}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.11, ease: SNAPPY_EASE }}
      className="will-change-transform"
    >
      {children}
    </motion.div>
  );
}

export function NavPillIndicator({
  layoutId = "activeNavPill",
  className = "",
}: {
  layoutId?: string;
  className?: string;
}) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={SPRING_PILL}
      className={`absolute inset-0 z-0 pointer-events-none will-change-transform ${className}`}
    />
  );
}

export function BentoStagger({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function BentoCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={bentoItemVariants}
      className={`will-change-transform ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function StatsCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend = "neutral",
  accentClass = "bg-teal-500/12 text-teal-700 border-teal-500/20",
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  trend?: "up" | "down" | "neutral";
  accentClass?: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ duration: 0.11, ease: SNAPPY_EASE }}
      className="glass-card p-5 rounded-2xl min-w-0 will-change-transform"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500 truncate">{title}</p>
          <h3
            className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums truncate mt-1.5"
            title={value}
          >
            {value}
          </h3>
          {subtitle && (
            <p
              className={`flex items-center gap-1 text-xs font-semibold mt-1.5 truncate ${
                trend === "up"
                  ? "text-emerald-600"
                  : trend === "down"
                  ? "text-rose-600"
                  : "text-teal-700"
              }`}
            >
              {trend === "up" && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
              {trend === "down" && <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">{subtitle}</span>
            </p>
          )}
        </div>
        <div
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${accentClass}`}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </motion.div>
  );
}

export function FeedbackBanner({
  message,
  type = "error",
  className = "",
}: {
  message: string | null | undefined;
  type?: "error" | "success" | "info";
  className?: string;
}) {
  return (
    <AnimatePresence>
      {message ? (
        <motion.div
          key={`${type}-${message}`}
          initial={{ opacity: 0, y: -5, scale: 0.985 }}
          animate={
            type === "error"
              ? {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  x: [0, -4, 4, -2, 2, 0],
                }
              : { opacity: 1, y: 0, scale: 1 }
          }
          exit={{ opacity: 0, y: -4, scale: 0.985 }}
          transition={{
            duration: type === "error" ? 0.2 : 0.11,
            ease: SNAPPY_EASE,
          }}
          className={`will-change-transform ${className}`}
        >
          {message}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function QuickPopover({
  open,
  children,
  className = "",
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0, y: -3, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -3, scale: 0.985 }}
          transition={{ duration: 0.09, ease: SNAPPY_EASE }}
          className={`origin-top-right will-change-transform ${className}`}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}


export function TactilePress3DCard({
  children,
  className = "",
  maxTilt = 4.2,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const pressed = useMotionValue(0);

  const springConfig = { stiffness: 320, damping: 28, mass: 0.5 };
  const smoothX = useSpring(mouseX, springConfig);
  const smoothY = useSpring(mouseY, springConfig);
  const smoothGlareX = useSpring(glareX, springConfig);
  const smoothGlareY = useSpring(glareY, springConfig);
  const smoothPressed = useSpring(pressed, { stiffness: 380, damping: 30 });

  // Inverted axes: hovering any edge presses that edge subtly INTO the screen
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [maxTilt, -maxTilt]);
  const rotateY = useTransform(smoothX, [-0.5, 0.5], [maxTilt, -maxTilt]);
  const scale = useTransform(smoothPressed, [0, 1], [1, 0.992]);
  const glareOpacity = useTransform(smoothPressed, [0, 1], [0, 1]);
  const glareBackground = useMotionTemplate`radial-gradient(380px circle at ${smoothGlareX}% ${smoothGlareY}%, rgba(255, 255, 255, 0.18), rgba(94, 234, 212, 0.06) 42%, transparent 72%)`;

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(Math.max(-0.5, Math.min(0.5, nx)));
    mouseY.set(Math.max(-0.5, Math.min(0.5, ny)));
    glareX.set((nx + 0.5) * 100);
    glareY.set((ny + 0.5) * 100);
    pressed.set(1);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
    pressed.set(0);
  };

  return (
    <div style={{ perspective: 1100 }} className={className}>
      <motion.div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX,
          rotateY,
          scale,
          transformStyle: "preserve-3d",
        }}
        className="relative rounded-[1.75rem] will-change-transform"
      >
        {children}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: glareOpacity,
            background: glareBackground,
          }}
          className="pointer-events-none absolute inset-0 rounded-[1.75rem]"
        />
      </motion.div>
    </div>
  );
}
