import type { ButtonHTMLAttributes } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost'

export function Button({
  variant = 'secondary',
  size = 'md',
  icon = false,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  icon?: boolean
}) {
  const classes = ['wbtn', `wbtn-${variant}`, `wbtn-${size}`, icon ? 'wbtn-icon' : '', className]
  return <button type={type} className={classes.filter(Boolean).join(' ')} {...rest} />
}
