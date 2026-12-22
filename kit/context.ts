// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 WittyWilla and contributors

import { createContext, useContext } from 'react'
import type { ReaderHost } from './host'

/** A reader's components ask for their host here: `<HostContext.Provider value={host}>`. */
export const HostContext = createContext<ReaderHost | null>(null)
export function useHost(): ReaderHost {
  const h = useContext(HostContext)
  if (!h) throw new Error('a reader needs a HostContext provider')
  return h
}
