import type { ReactNode } from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  type Variants,
} from "framer-motion";

// Exponential-out curve tuned for 120Hz/60Hz displays (GPU transform + opacity only)
export const SNAPPY_EASE = [0.22, 1, 0.36, 1] as const;

export const SPRING_PILL = {
  type: "spring" as const,
  stiffness: 480,
  damping: 35,
  mass: 0.7,
};

const bentoContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.025,
      delayChildren: 0.01,
    },
  },
};

const bentoItemVariants: Variants = {
  hidden: { opacity: 0, y: 8, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.18, ease: SNAPPY_EASE },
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
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={activeKey}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: SNAPPY_EASE }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </AnimatePresence>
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
      className={`absolute inset-0 rounded-full -z-10 will-change-transform ${className}`}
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
    <AnimatePresence mode="wait">
      {message ? (
        <motion.div
          key={`${type}-${message}`}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={
            type === "error"
              ? {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  x: [0, -5, 5, -3, 3, 0],
                }
              : { opacity: 1, y: 0, scale: 1 }
          }
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{
            duration: type === "error" ? 0.26 : 0.16,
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
          initial={{ opacity: 0, y: -4, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97 }}
          transition={{ duration: 0.13, ease: SNAPPY_EASE }}
          className={`origin-top-right will-change-transform ${className}`}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
