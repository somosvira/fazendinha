import { useEffect, useLayoutEffect } from "react";

// A renderização sem DOM não tem dimensões, rolagem ou foco a ajustar antes da pintura.
export const useLayoutEffectNoNavegador = typeof document === "undefined" ? useEffect : useLayoutEffect;
