import * as RadixTabs from '@radix-ui/react-tabs'
import type { ComponentProps, ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'

const listClass = 'flex gap-5 overflow-x-auto border-b border-line [scrollbar-width:none]'
const tabClass =
  '-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-ink-muted ' +
  'transition-colors duration-150 hover:text-ink'
const activeClass = 'border-accent! text-ink!'

export function Tabs({ className, ...props }: ComponentProps<typeof RadixTabs.Root>) {
  return <RadixTabs.Root className={cn('flex min-w-0 flex-col', className)} {...props} />
}

export function TabsList({ className, ...props }: ComponentProps<typeof RadixTabs.List>) {
  return <RadixTabs.List className={cn(listClass, className)} {...props} />
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof RadixTabs.Trigger>) {
  return (
    <RadixTabs.Trigger
      className={cn(tabClass, 'data-[state=active]:border-accent data-[state=active]:text-ink', className)}
      {...props}
    />
  )
}

export function TabsContent({ className, ...props }: ComponentProps<typeof RadixTabs.Content>) {
  return <RadixTabs.Content className={cn('pt-5', className)} {...props} />
}

export interface LinkTab {
  to: string
  label: ReactNode
  end?: boolean
}

/** Pestañas que son rutas (subnavegación de una sección). */
export function LinkTabs({ label, tabs, className }: { label: string; tabs: ReadonlyArray<LinkTab>; className?: string }) {
  return (
    <nav aria-label={label} className={cn(listClass, className)}>
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => cn(tabClass, isActive && activeClass)}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
