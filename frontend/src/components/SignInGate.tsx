import App from "../App";
import { useSession } from "../hooks/useSession";
import { SignInChecking, SignInScreen, SignInUnreachable } from "./SignInScreen";

/**
 * Shows the app only once the server says this browser may use it, so the
 * app's own requests never start before sign-in.
 */
export function SignInGate() {
  const { state, retry, markSignedIn, signOut } = useSession();

  switch (state.kind) {
    case "checking":
      return <SignInChecking />;
    case "unreachable":
      return <SignInUnreachable error={state.error} onRetry={retry} />;
    case "signed-out":
      return <SignInScreen expired={state.expired} onSignedIn={markSignedIn} />;
    case "open":
      return <App />;
    case "signed-in":
      return <App onSignOut={signOut} />;
  }
}
