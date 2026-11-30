/* Popover (Radix) — superfície flutuante ancorada num trigger, com os tokens
 * editoriais. Segue o padrão dos demais primitivos: React 18 forwardRef (NÃO
 * ref-as-prop), data-slot, cantos retos (--radius: 0) e paleta papel/tinta. */

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { cn } from "@/lib/utils";

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content> & { container?: HTMLElement | null }
>(({ className, align = "center", sideOffset = 4, container, onWheel, onTouchMove, ...props }, ref) => (
  <PopoverPrimitive.Portal container={container}>
    <PopoverPrimitive.Content
      ref={ref}
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      className={cn(
        "z-[1200] w-72 border border-border bg-popover p-4 text-popover-foreground shadow-[0_12px_32px_rgba(20,25,26,0.18)] outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
        className,
      )}
      // O popover é renderizado fora do diálogo, e o bloqueio de rolagem do diálogo descarta
      // roda e toque vindos de fora dele. Parar a propagação aqui devolve a rolagem às listas
      // internas (seletores com muitas opções) sem tornar o resto da tela inerte.
      onWheel={(evento) => { evento.stopPropagation(); onWheel?.(evento); }}
      onTouchMove={(evento) => { evento.stopPropagation(); onTouchMove?.(evento); }}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor };
