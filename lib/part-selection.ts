export type PartSelection = {
  selected: string | null;
  hovered: string | null;
  focused: string | null;
  latest: "hover" | "focus";
};

export const noPart: PartSelection = { selected: null, hovered: null, focused: null, latest: "hover" };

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
      return { ...state, hovered: action.part, latest: "hover" };
    case "focus":
      return { ...state, focused: action.part, latest: "focus" };
  }
}

export function highlightedPart(state: PartSelection) {
  // Neither input fires a new event when the other preview ends.
  const preview = state.latest === "focus"
    ? state.focused ?? state.hovered
    : state.hovered ?? state.focused;
  return preview ?? state.selected;
}
