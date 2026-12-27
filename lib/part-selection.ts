export type PartSelection = {
  selected: string | null;
  hovered: string | null;
  focused: string | null;
};

export const noPart: PartSelection = { selected: null, hovered: null, focused: null };

type Action =
  | { type: "reset" }
  | { type: "toggle" | "select"; part: string }
  | { type: "hover" | "focus"; part: string | null };

export function partSelection(state: PartSelection, action: Action): PartSelection {
  switch (action.type) {
    case "reset":
      return noPart;
    case "toggle":
      return state.selected === action.part ? noPart : { ...noPart, selected: action.part };
    case "select":
      return { ...noPart, selected: action.part };
    case "hover":
      return { ...state, hovered: action.part };
    case "focus":
      // Keyboard navigation must work even when the pointer stays over a different step.
      return { ...state, focused: action.part, hovered: action.part ? null : state.hovered };
  }
}

export function highlightedPart(state: PartSelection) {
  return state.hovered ?? state.focused ?? state.selected;
}
