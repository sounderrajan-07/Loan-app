import React from 'react';
import { FpDialog } from './ui/fp-dialog';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from './ui/command';
import { trText } from '../i18n/translations';

/**
 * Ctrl/Cmd+K command palette: navigate views and run quick actions.
 * Labels come from the existing EN/Tamil translations.
 */
export default function CommandPalette({ open, onOpenChange, lang = 'en', navItems = [], quickActions = [] }) {
  const run = (fn) => () => {
    onOpenChange(false);
    if (fn) fn();
  };
  return (
    <FpDialog
      open={open}
      onOpenChange={onOpenChange}
      className="p-0 overflow-hidden"
      style={{ padding: 0, maxWidth: 560 }}
      aria-describedby={undefined}
    >
      <Command label={trText(lang, 'ui.quick_action')} className="bg-transparent">
        <CommandInput placeholder={trText(lang, 'ui.search')} />
        <CommandList>
          <CommandEmpty>{trText(lang, 'ui.all_clear_no_alerts')}</CommandEmpty>
          <CommandGroup heading={trText(lang, 'ui.primary_navigation')}>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.id}
                  value={`${item.id} ${item.label}`}
                  onSelect={run(item.onSelect)}
                  className="tamil-text"
                >
                  {Icon && <Icon size={16} aria-hidden="true" />}
                  <span>{item.label}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
          {quickActions.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading={trText(lang, 'ui.quick_action')}>
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <CommandItem
                      key={action.id}
                      value={`${action.id} ${action.label}`}
                      onSelect={run(action.onClick)}
                      className="tamil-text"
                    >
                      {Icon && <Icon size={16} aria-hidden="true" />}
                      <span>{action.label}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
    </FpDialog>
  );
}
