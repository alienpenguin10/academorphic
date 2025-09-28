'use client'

import { cn } from '@/lib/utils'

function IconLogo({ className, ...props }: React.ComponentProps<'img'>) {
  return (
    <img
      src="./academorphic_logo.svg"
      alt="Academorphic Logo"
      className={cn('h-4 w-4', className)}
      {...props}
    />
  )
}

export { IconLogo }
