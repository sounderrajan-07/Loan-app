import React from 'react';
import { cn } from 'cn';
import { Dialog, DialogContent } from './dialog';

/**
 * FinancePro dialog wrapper: keeps the existing glass modal styling and mobile
 * bottom-sheet behavior while using shadcn/Radix Dialog for focus trap, Escape
 * close, enter/exit animation and overlay-click close.
 */
export function FpDialog({ open = true, onOpenChange, className = '', overlayClassName = 'modal-backdrop', children, ...props }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={overlayClassName}
        className={cn(
          'modal block shadow-none ring-0',
          'max-[768px]:top-auto max-[768px]:bottom-0 max-[768px]:left-0 max-[768px]:right-0',
          'max-[768px]:translate-x-0 max-[768px]:translate-y-0',
          'max-[768px]:w-full max-[768px]:max-w-full',
          className,
        )}
        {...props}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}
