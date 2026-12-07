# Public Mineflayer Render Panel

A public, no-login dashboard for manually connecting/disconnecting a Mineflayer bot and sending ordinary in-game chat messages.

## Public access warning
There is no password or login. Anyone who knows or discovers the public Render URL can view the dashboard, connect/disconnect the bot, and send in-game chat messages while it is online. Do not use this mode if you need private control. Basic rate limits are included, but this is not a secure private admin panel.

Use only on Minecraft servers where you have permission to run a bot. Check server rules first. Slash commands are disabled.

## Minecraft 26.2 compatibility
This build pins an independent Mineflayer 26.2 distribution, not the official PrismarineJS release. It requires Node.js 22 or newer. This package is third-party; review its source and release before deploying. If installation fails, check Render's build logs.

## Render deployment
1. Upload this folder to a GitHub repository.
2. In Render choose New > Web Service and connect the repository.
3. Build command: `npm install`
4. Start command: `npm start`\n5. Set Node.js runtime to 22 or newer (for example, `NODE_VERSION=22.14.0` if supported by the selected Render image).
5. Add environment variables:
   - `BOT_USERNAME` = your chosen bot name (up to 16 characters)
   - `MC_HOST` = `team-10.playmc.world`
   - `MC_PORT` = `25565` unless server staff gives another port
   - `MC_AUTH` = `offline` only if the server allows offline-mode connections
6. Deploy and open your public `onrender.com` URL. No password is required.

## Local run
Run `npm install`, then `npm start`, and open `http://localhost:10000`.

## Hosting limitations
Render free web services may sleep after inactivity and can restart. This is not guaranteed 24/7 hosting. A bot's outbound Minecraft connection does not guarantee the web service remains awake.

If the server requires Microsoft authentication, do not put your Microsoft password into this project. Configure an appropriate supported authentication method securely.


## Automatic reconnect
After pressing Connect, the bot retries after unexpected disconnects. The delay starts at 5 seconds, increases up to 60 seconds, and stops after 12 consecutive attempts. Press Connect again to restart retries. Press Disconnect to disable retries immediately. This runs only while the Render service process is alive; it cannot prevent Render free-tier sleep or platform restarts.
