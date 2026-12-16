import { useLearningRadio } from "../radio/station";

export function useLogout() {
  const { clear } = useUserSession();
  const me = useMe();
  const localePath = useLocalePath();
  const radio = useLearningRadio();
  return async () => {
    radio?.stop();
    await clear();
    me.value = undefined;
    clearNuxtData();
    await navigateTo(localePath("/"));
  };
}
