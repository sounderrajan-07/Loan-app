import React from 'react';
import { cn } from 'cn';
import { Drawer, DrawerContent, DrawerTitle } from './drawer';

/**
 * Velocity-aware bottom sheet (Vaul): swipe-to-dismiss with velocity, and the
 * background scales back via shouldScaleBackground. Falls back to the existing
 * More-sheet styling.
 */
export function FpSheet({ open, onOpenChange, className = '', title, children, ...props }) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground>
      <DrawerContent
        overlayClassName="more-sheet-backdrop"
        className={cn('more-sheet glass block', 'shadow-lg', className)}
        {...props}
      >
        {title && <DrawerTitle className="sr-only">{title}</DrawerTitle>}
        {children}
      </DrawerContent>
    </Drawer>
  );
}
