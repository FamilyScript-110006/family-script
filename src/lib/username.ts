export const usernamePattern = /^[a-zA-Z0-9._-]{3,30}$/;

export function invitationSender(user: { name: string; username: string | null }) {
  return user.username ? `${user.name} (@${user.username})` : user.name;
}
