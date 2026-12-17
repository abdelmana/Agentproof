// Mode présentation (touche P) : vues de démo, identifiants et coûts masqués, données personnelles caviardées.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

interface Ctx { on: boolean; toggle: () => void; mask: (text: string) => string }
const PresentationContext = createContext<Ctx>({ on: false, toggle: () => {}, mask: (t) => t })

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
const SECRET = /((?:mot de passe|password|mdp)\s*[:=]?\s*)(\S+)/gi

export function maskText(text: string): string {
  return text
    .replace(EMAIL, (m) => `${m[0]}•••@${m.split('@')[1].replace(/^[^.]+/, '•••')}`)
    .replace(SECRET, (_m, p1: string) => `${p1}••••••`)
}

export function PresentationProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(() => localStorage.getItem('presentation') === '1')
  const toggle = useCallback(() => setOn((v) => !v), [])
  useEffect(() => {
    document.documentElement.classList.toggle('presenting', on)
    localStorage.setItem('presentation', on ? '1' : '0')
  }, [on])
  const mask = useCallback((t: string) => (on ? maskText(t) : t), [on])
  return <PresentationContext.Provider value={{ on, toggle, mask }}>{children}</PresentationContext.Provider>
}

export const usePresentation = () => useContext(PresentationContext)
