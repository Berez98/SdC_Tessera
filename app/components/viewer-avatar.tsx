import type { Profile } from "../../lib/auth/session.ts";
import { getViewerAvatarUrl } from "../../lib/profile/queries.ts";
import { Avatar } from "./avatar.tsx";

type Props = {
  profile: Profile;
};

export async function ViewerAvatar({ profile }: Props) {
  const avatarUrl = await getViewerAvatarUrl();
  return (
    <Avatar
      src={avatarUrl}
      name={profile.display_name}
      themeColor={profile.theme_color}
      size="sm"
    />
  );
}
