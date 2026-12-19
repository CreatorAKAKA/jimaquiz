import './Navbar.css'

type NavbarProps = {
  pathname: string
  navigate: (path: string) => void
  onReview: () => void
}

export default function Navbar({
  pathname,
  navigate,
  onReview
}: NavbarProps) {
  const links = [
    { label: 'Dashboard', path: '/' },
    { label: 'Create', path: '/create' },
    { label: 'Review', path: '/review' },
    { label: 'Dictionary', path: '/dictionary' },
    { label: 'Collections', path: '/collections' },
    { label: 'KanjiDex', path: '/kanjidex' },
    { label: 'Strokle', path: '/strokle' },
    { label: 'Fukanji', path: '/fukanji' }
  ]

  return (
    <header className="navbar">
      <button
        className="navbar-logo"
        onClick={() => navigate('/')}
      >
        ジマクイズ 🌸
      </button>

      <nav className="navbar-links">
        {links.map(({ label, path }) => (
          <button
            key={path}
            className={
              pathname === path ||
              (path === '/collections' &&
                (pathname.startsWith('/collections/') ||
                 pathname.startsWith('/sets/')))
                ? 'active'
                : ''
            }
            onClick={() =>
              path === '/review'
                ? onReview()
                : navigate(path)
            }
          >
            {label}
          </button>
        ))}
      </nav>
    </header>
  )
}