/**
 * Decides WHEN the app's one WebSocket is allowed to exist.
 *
 * It sits above the routes in App.jsx, so moving between pages never drops the
 * connection. There is deliberately no React context value here: the socket is
 * a single shared connection in Services/Global/socketService.js, and components
 * reach it with useWebSocket() from anywhere in the tree. This component owns
 * only the LIFECYCLE:
 *
 *   signed in on load  -> allow    (enable)
 *   signs in           -> allow    (onTokensChanged fires with a new token)
 *   signs out          -> close    (onTokensChanged fires with null)
 *
 * "Allow", not "open". The socket is NOT opened here, because a page that
 * never uses it should not be talking to the server at all - and a backend
 * that happens to be down should not put an error in the console of a screen
 * that was not even asking for live data.
 *
 * It opens by itself the first time a screen actually needs it: a send(), or a
 * module that asks for it with `connectOnMount`. See Services/Global/socketService.js.
 *
 * The one exception is the bell's ws/notifications/: the server pushes on it
 * unasked, so it is opened here at the start of the session (startSession).
 */

import { useEffect } from 'react'

import { appSocket } from '@/Services/Global/socketService'
import { tallySocket } from '@/Services/Tally/tallyConnectionService'
import { notificationSocket } from '@/Services/Notification/notificationService'
import { isLoggedIn, onTokensChanged } from '@/Services/Auth/tokenService'

// Every connection whose lifecycle follows the session: the shared one, the
// footer's dedicated Tally-check one, and the bell's receive-only
// ws/notifications/. The two Tally ones still open only when used; every one
// is closed on sign-out.
const SOCKETS = [appSocket, tallySocket, notificationSocket]

/**
 * A session has started (sign-in) or is already there (reload): allow every
 * connection, and open the bell's one now. ws/notifications/ is per user, not
 * per company, so this is the ONE notification connection of the session -
 * the bell only listens to it, and switching company, opening the panel or
 * moving between pages never opens another.
 */
const startSession = () => {
  SOCKETS.forEach((socket) => socket.enable())
  notificationSocket.ensureConnected()
}

const SocketProvider = ({ children }) => {
  useEffect(() => {
    // A reload keeps the saved session but loses the connection, so start it
    // again. A visitor on the login page has no token, so nothing is allowed
    // until they sign in.
    if (isLoggedIn()) startSession()

    // tokenService tells us the moment a token is saved or cleared, which is
    // exactly when the socket should be allowed or shut down.
    const stopListening = onTokensChanged((accessToken) => {
      if (!accessToken) {
        SOCKETS.forEach((socket) => socket.disconnect())
        return
      }
      // At sign-in the token is saved a moment BEFORE the user's uuid
      // (saveSession: tokens first, then the user fields, in one go). Waiting
      // for that to finish means the connection is made as the user who just
      // signed in - with no uuid yet, it would not be made at all.
      queueMicrotask(startSession)
    })

    return () => {
      stopListening()

      // Note: the socket is deliberately NOT closed here.
      //
      // This component only unmounts when the whole app goes away, and the
      // browser closes the socket for us then. Closing it here would also fire
      // in development, where <StrictMode> mounts every component twice, so
      // each reload would tear the connection down and build it up again.
      //
      // Signing out still closes it: the listener above calls disconnect()
      // the moment the token is cleared.
    }
  }, [])

  return children
}

export default SocketProvider
