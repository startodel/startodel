import { useLearningRadioSession } from "../radio/session";

export function useLogout() {
  const { clear } = useUserSession();
  const me = useMe();
  const localePath = useLocalePath();
  const radio = useLearningRadioSession();
  return async () => {
    radio?.stop();
    await clear();
    me.value = undefined;
    clearNuxtData();
    await navigateTo(localePath("/"));
  };
}
