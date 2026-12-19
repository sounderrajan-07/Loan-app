import React from 'react';
import { cn } from 'cn';
import { Sheet, SheetContent, SheetTitle } from './sheet';

/** FinancePro bottom sheet with the existing More-sheet styling. */
export function FpSheet({ open, onOpenChange, className = '', title, children, ...props }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        overlayClassName="more-sheet-backdrop"
        className={cn('more-sheet glass block', 'shadow-lg', className)}
        {...props}
      >
        {title && <SheetTitle className="sr-only">{title}</SheetTitle>}
        {children}
      </SheetContent>
    </Sheet>
  );
}
