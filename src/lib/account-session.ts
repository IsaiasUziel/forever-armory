import { read, write } from './storage';

const SESSION_KEY = 'forever-armory.signed-in.v1';

export const isSignedInHere = () => read(SESSION_KEY) === true;

export function rememberSignedIn(signedIn: boolean) {
  if (isSignedInHere() !== signedIn) write(SESSION_KEY, signedIn);
}
