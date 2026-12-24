import { useState, useEffect } from 'react'

export type Environment = 'dawn' | 'day' | 'dusk' | 'night'

export const ENVIRONMENTS = {
  dawn: {
    sky: '#e9b5b5',
    wave: '#b2a9d9',
    ocean: [119, 127, 181],
  },
  day: {
    sky: '#b8e8ff',
    wave: '#8ad8f5',
    ocean: [80, 185, 235],
  },
  dusk: {
    sky: '#d999ae',
    wave: '#a58ac0',
    ocean: [98, 90, 158],
  },
  night: {
    sky: '#10182f',
    wave: '#293e63',
    ocean: [32, 54, 87],
  },
}

export function getEnvironment(
  date = new Date()
): Environment {
  const hour = date.getHours()

  if (hour >= 5 && hour < 7) return 'dawn'
  if (hour >= 7 && hour < 17) return 'day'
  if (hour >= 17 && hour < 19) return 'dusk'

  return 'night'
}

export type EnvironmentPreference = 'auto' | 'day' | 'night'

export function useEnvironment(
  preference: EnvironmentPreference = 'auto'
): Environment {
  const [environment, setEnvironment] = useState(
    () => getEnvironment()
  )

  useEffect(() => {
    setEnvironment(getEnvironment())

    if (preference !== 'auto') return

    const interval = window.setInterval(() => {
      setEnvironment(getEnvironment())
    }, 10000)

    return () => window.clearInterval(interval)
  }, [preference])

  return preference === 'auto' ? environment : preference
}
