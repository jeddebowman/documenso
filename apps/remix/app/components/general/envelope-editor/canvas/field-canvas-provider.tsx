import type { TLocalField } from '@documenso/lib/client-only/hooks/use-editor-fields';
import { createContext, type ReactNode, type RefObject, useContext, useRef } from 'react';

import type { EnvelopeCanvas } from './envelope-canvas-types';

export type DropPage = {
  canvas: EnvelopeCanvas;
  receive: (items: TLocalField[], copy: boolean) => void;
};

type CanvasSession = {
  pages: RefObject<Map<HTMLDivElement, DropPage>>;
  scrollParent: RefObject<HTMLDivElement | null>;
  clipboard: RefObject<TLocalField[]>;
  active: RefObject<(() => void) | null>;
};

const CanvasContext = createContext<CanvasSession | null>(null);

export const FieldCanvasProvider = ({
  scrollParent,
  children,
}: {
  scrollParent: CanvasSession['scrollParent'];
  children: ReactNode;
}) => {
  const pages = useRef(new Map<HTMLDivElement, DropPage>());
  const clipboard = useRef<TLocalField[]>([]);
  const active = useRef<(() => void) | null>(null);
  return <CanvasContext.Provider value={{ scrollParent, clipboard, active, pages }}>{children}</CanvasContext.Provider>;
};

export const useCanvasSession = () => useContext(CanvasContext);
