export type CardName =
  | { kind: "split"; firstName: string; lastName: string; fullName: string }
  | { kind: "display"; fullName: string };

type CardProfile = {
  display_name: string;
  first_name: string | null;
  last_name: string | null;
};

export function getCardName(profile: CardProfile): CardName {
  const firstName = profile.first_name?.trim() ?? "";
  const lastName = profile.last_name?.trim() ?? "";
  if (firstName && lastName) {
    return {
      kind: "split",
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`,
    };
  }
  return { kind: "display", fullName: profile.display_name };
}
