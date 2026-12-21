import * as React from "react"
import { cn } from "cn"
import { motion } from "motion/react"
import { SPRING, motionTransition, useReducedMotion } from "@/lib/motion"

function Input({
  className,
  type,
  error = false,
  reducedMotion,
  ...props
}) {
  const hookReduced = useReducedMotion()
  const reduced = reducedMotion ?? hookReduced
  return (
    <motion.input
      animate={error && !reduced ? { x: [0, -6, 6, -4, 4, 0] } : { x: 0 }}
      transition={motionTransition(reduced, SPRING.shake)}
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
