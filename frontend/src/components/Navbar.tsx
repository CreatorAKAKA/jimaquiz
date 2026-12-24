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
    { label: 'Fukanji', path: '/fukanji' },
    { label: 'Majitori', path: '/majitori' },
    { label: 'Suikanji', path: '/suikanji' }
  ]

  return (
    <header className={`navbar ${pathname === '/fukanji' ? 'navbar-pixel' : ''}`}>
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
            className={[
              pathname === path ||
              (path === '/collections' &&
                (pathname.startsWith('/collections/') ||
                 pathname.startsWith('/sets/')))
                ? 'active'
                : '',
              path === '/fukanji' ? 'nav-fukanji' : ''
            ].filter(Boolean).join(' ')}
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