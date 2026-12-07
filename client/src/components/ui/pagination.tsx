// Adaptado do registro shadcn/ui new-york para navegação em estado local.
import * as React from "react"
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react"

import { cn } from "@/lib/utils"
import { buttonVariants, type ButtonProps } from "@/components/ui/button"

const Pagination = ({ className, ...props }: React.ComponentProps<"nav">) => (
  <nav
    role="navigation"
    aria-label="Paginação"
    className={cn("mx-auto flex w-full justify-center", className)}
    {...props}
  />
)
Pagination.displayName = "Pagination"

const PaginationContent = React.forwardRef<
  HTMLUListElement,
  React.ComponentProps<"ul">
>(({ className, ...props }, ref) => (
  <ul
    ref={ref}
    className={cn("flex flex-row items-center gap-1", className)}
    {...props}
  />
))
PaginationContent.displayName = "PaginationContent"

const PaginationItem = React.forwardRef<
  HTMLLIElement,
  React.ComponentProps<"li">
>(({ className, ...props }, ref) => (
  <li ref={ref} className={className} {...props} />
))
PaginationItem.displayName = "PaginationItem"

type PaginationLinkProps = {
  isActive?: boolean
} & Pick<ButtonProps, "size"> &
  React.ComponentProps<"button">

const PaginationLink = ({
  className,
  isActive,
  size = "icon",
  ...props
}: PaginationLinkProps) => (
  <button
    type="button"
    aria-current={isActive ? "page" : undefined}
    className={cn(
      buttonVariants({
        variant: isActive ? "outline" : "ghost",
        size,
      }),
      isActive && "bg-background text-foreground shadow-xs",
      "aria-disabled:cursor-default aria-disabled:opacity-60 aria-disabled:hover:text-inherit",
      className
    )}
    {...props}
  />
)
PaginationLink.displayName = "PaginationLink"

const PaginationPrevious = ({
  className,
  mostrarTexto = false,
  ...props
}: React.ComponentProps<typeof PaginationLink> & { mostrarTexto?: boolean }) => (
  <PaginationLink
    aria-label={mostrarTexto ? "Anterior" : "Página anterior"}
    className={cn("max-sm:size-11", mostrarTexto && "min-[541px]:w-auto min-[541px]:gap-1 min-[541px]:px-2.5", className)}
    {...props}
  >
    <ChevronLeft aria-hidden="true" />
    {mostrarTexto && <span className="hidden min-[541px]:inline">Anterior</span>}
  </PaginationLink>
)
PaginationPrevious.displayName = "PaginationPrevious"

const PaginationNext = ({
  className,
  mostrarTexto = false,
  ...props
}: React.ComponentProps<typeof PaginationLink> & { mostrarTexto?: boolean }) => (
  <PaginationLink
    aria-label={mostrarTexto ? "Próxima" : "Próxima página"}
    className={cn("max-sm:size-11", mostrarTexto && "min-[541px]:w-auto min-[541px]:gap-1 min-[541px]:px-2.5", className)}
    {...props}
  >
    {mostrarTexto && <span className="hidden min-[541px]:inline">Próxima</span>}
    <ChevronRight aria-hidden="true" />
  </PaginationLink>
)
PaginationNext.displayName = "PaginationNext"

const PaginationEllipsis = ({
  className,
  ...props
}: React.ComponentProps<"span">) => (
  <span
    aria-hidden
    className={cn("flex h-9 w-9 items-center justify-center", className)}
    {...props}
  >
    <MoreHorizontal className="h-4 w-4" />
  </span>
)
PaginationEllipsis.displayName = "PaginationEllipsis"

export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
}

