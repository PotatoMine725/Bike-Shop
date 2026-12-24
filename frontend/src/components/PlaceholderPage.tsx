export function PlaceholderPage({
  title,
  className = 'text-3xl font-bold tracking-tight sm:text-4xl',
}: {
  title: string
  className?: string
}) {
  return <h1 className={className}>{title}</h1>
}
