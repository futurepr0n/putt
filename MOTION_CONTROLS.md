# Phone motion controls for Arcade and Pro

**Give players two ways to play.** Arcade separates the decision about where to putt from the challenge of how hard to swing. Pro asks the player to line up the shot and deliver the club face under one continuous hold. Both play the same course and use the same scoring, launch curve and ball physics.

| Player decision | Arcade | Pro |
| --- | --- | --- |
| How do I play? | Hold AIM, turn, release. Hold PUTT and swing through. Tap-to-arm is also available. | Hold one button, steer the line, swing back and through, then release. |
| What sets direction? | Locked aim with a small correction for face twist | The line chosen at address plus the calibrated face angle delivered at contact |
| What does setup teach? | One gentle, normal and firm putt teach the main rotation axis and approximate power range. | Learn swing travel and use handle rotation to aim before the backswing and control the face during the stroke. Learn repeatable power from multiple examples. |
| What if setup is difficult? | Play with defaults. Similar strengths keep the standard power curve. | Retry the problem movement, preserve progress, or return to Arcade without losing the previous profile. |

**Why keep both?** Three full strokes answer whether a phone sees a repeatable arc and which strength feels normal. They do not independently identify a left or right face rotation. The extra motions have a purpose in Pro. Repeating a pose until it matches one earlier peak is a poor test of that skill. A small number of successful putts also cannot establish how well a profile generalizes to new grips or devices.

## Where the current mechanics live

| Responsibility | Source | Contract |
| --- | --- | --- |
| Hold ownership | [hold.js](public/hold.js) | First accepted pointer owns the hold. Ignore secondary fingers. Owner cancellation aborts. |
| Sensor adapters | [sensors.js](public/sensors.js) | Prefer a fresh Gyroscope stream, then DeviceMotion, then approximate rates from orientation differences. Pin one source per attempt. |
| Rotation and contact | [motion.js](public/motion.js) | Integrate rates into relative orientation. Detect the apex and the forward crossing. Latch one shot decision per attempt. |
| Guided examples | [calibration.js](public/calibration.js) | Collect stable samples, guide motions, handle retries and save profiles. |
| Player and turn state | [controller.js](public/controller.js) | Choose the mode, route readings, show feedback and guard Practice. |
| Delivery | [server.js](server.js), [SocketManager.js](public/js/core/SocketManager.js) | Check the sending socket, forward player-tagged inputs and return targeted acknowledgements. |
| Application | [Game.js](public/js/core/Game.js), [CourseManager.js](public/js/course/CourseManager.js), [Ball.js](public/js/course/Ball.js) | Validate turn and attempt, launch the ball and record a stroke only after launch succeeds. |

## Shared measurements

Use monotonically increasing milliseconds for samples and degrees per second for phone-local angular rates. The Gyroscope adapter converts radians per second. The current DeviceMotion adapter takes beta, gamma and alpha in that order. Verify the signs on each physical device with separate rotations about the short edge, long edge and screen normal. A change to units or axis mapping needs a new profile version.

A rotation sample is an object such as `{t: 1250, x: -82, y: 3, z: 1}`. Optional `acc` contains linear acceleration in m/s². The controller uses acceleration to flag a bump. A shaft tip drawn from orientation assumes a fixed pivot. Translation with no phone rotation can be invisible to this detector. A game needing measured hand position needs another source of positional evidence.

For every accepted sample, subtract the rate bias, limit abrupt changes, use elapsed time to integrate the average rate and normalize the orientation quaternion. Project the resulting rotation vector onto the learned stroke and twist axes. Preserve signed travel. The swing must go back, reverse and pass through zero in the forward direction. Interpolate the contact time between samples bracketing zero. A single negative rate or button release cannot establish contact.

Arcade's live result uses `raw = 0.70 × backswingDeg / 40 + 0.30 × speedDegPerSec / 208`. Map the three calibrated anchors to 24%, 54% and 90% using linear interpolation. Apply the player's power scale and clamp to 0–100%. The ring during takeaway estimates power from length alone. The game converts final power to launch speed with `0.3 + 6.7 × power^1.2` m/s. A cancellation must emit no shot because even zero power moves the ball.

## Pro calibration

Select **Pro → Calibrate Pro**. Hold the phone like a short putter, choose the grip hand and tap Start once. Keep the screen orientation fixed. Settle at the imaginary ball between movements. A high tone asks for movement and a low tone confirms capture. Follow the text if sound is unavailable. No calibration movement is a scored shot.

| Prompts | Player action | What [pro.js](public/pro.js) learns |
| --- | --- | --- |
| 1–2 | Rock back, pause, and return. Repeat at a comfortable length. | Rehearse the backswing. Use these directions only if they agree with the later putts. |
| 3–4 | Twist the handle left, return to center, then twist right at the next cue. | The signed turn axis controls aim before takeaway and face rotation after it. |
| 5–7 | Three gentle straight putts | Short-stroke power and examples of the swing plane |
| 8–10 | Three normal straight putts | Typical power and more examples of the swing plane |
| 11–13 | Three comfortably firm putts | Upper power range and the final swing axis |

The [phone guide](public/controller.html) mirrors the backswing and follow-through for a left-handed grip. Left and right twists always mean the player's own left and right. The demo holds still while waiting for the phone to settle. On the high tone, follow the gold arrow back, then the green arrow through. With reduced motion enabled, arrows and text show direction. The number next to the title is progress through the routine.

The phone checks stillness before each example. Pro gives at least 2.1 seconds to get ready. In the most recent 450 ms, at least 85% of readings must be within 8°/s, with eight stable samples and a window spanning at least 340 ms. The component medians estimate bias. A sensor pause or timeout allows a retry of that movement.

The first four prompts are optional. Capture the first clear movement of at least 5° after a short pause at the end or a return of at least 20% from peak. A full stroke through the ball is only needed for the nine putts. **Skip to putts** skips the remaining warm-ups while retaining completed examples.

For the nine putts, find the largest set with a dot product of at least 0.6 relative to one example. Add compatible practice backswings, then normalize the sum. Exclude twists that overlap the swing axis too closely. Use the difference of two broadly opposite twists, or one useful twist when the pair disagrees. If neither is usable, reuse a compatible steering axis or choose a transverse device axis. This enables assisted aim and disables the twist correction. The player can repeat calibration to personalize it. A bad twist cannot block a full putt.

Power uses the median raw result in each group of three. Each anchor must exceed its predecessor by more than 0.04, starting at zero. Overlapping strengths or fewer than six agreeing putts use standard power. Closing abandons unsaved examples. Existing profiles remain usable until the new routine finishes.

Profiles are scoped by scheme, source, hand and screen angle. Arcade keeps the existing `putt.profile.v1` prefix and Pro uses `putt.pro.v1`. Each stores bias, stroke axis, twist axis and power anchors. Pro also stores raw steering direction and its projection perpendicular to the stroke. The active scheme is stored in `putt.scheme`. Storage failure leaves a tab-only profile. Sensor changes require a matching profile before Pro can play. Classic detection is an Arcade diagnostic option.

## One continuous Pro gesture

Press **HOLD** at address. Turn the grip until the arrow points along the intended line. Swing back and through while keeping the same finger down. Release after contact to reset. A straight putt can start immediately without steering.

| State | Phone behavior | What the game gets |
| --- | --- | --- |
| Aim | Integrate angular speed along the calibrated aim axis using adjacent readings. Limit the offset to ±90° relative to the current game line. | A temporary arrow and dotted path. The game's base angle stays unchanged. |
| Detect takeaway | Project the stroke axis perpendicular to steering. Require backward speed over 5°/s and over 60% of absolute steering speed, at least two consecutive candidate readings and 1.5° of accumulated travel. | The preview continues until confirmed. An interrupted candidate resets. |
| Swing | Freeze aim at the **start** of the candidate. Replay the buffered candidate readings into a fresh stroke detector. Only twist since takeaway affects face. | Power and deviation previews about every 50 ms. |
| Contact | Require a backswing ≥3°, at least 45 ms going back and 45 ms returning, two forward rates above 4°/s, a positive-to-zero crossing and a median speed above 4°/s. | One `throw` with the frozen line, face and power. The later release cannot rescore. |
| Abort | Release before crossing, owner cancellation, lost capture, timeout, sensor interruption, screen rotation, lost turn or disconnect discards the attempt. | Clear the preview when still connected and active. No scored shot. |

Pro allows 0.5° of face movement before applying a correction, then applies 80% of the excess up to ±12°. Arcade uses a 2° dead zone and ±5° maximum. These are starting values for playtesting. Keeping the phases separate prevents a deliberate aiming turn from also becoming a face error.

### Direction example

Suppose the game line is already 10° left of world forward. The player steers 20° left, then delivers 3° of rightward twist. The face adjustment is −2° after the dead zone and gain. The ball starts at **28° left**. The phone shows **18° left** relative to the original line. The same steering turn must never be applied twice.

The game uses `atan2(x, z)` in radians. Its launch angle is `baseRadians + (aimDeg + deviation) × π / 180`. [UIManager](public/js/ui/UIManager.js) draws the preview with the same [Game.shotLine](public/js/core/Game.js) used at launch. The final shot carries its own offset so a lost preview does not change direction.

### Network boundary

- Arcade keeps `aim_start`, relative `orientation` updates and `aim_end`. Pro uses `swing_data` previews and one self-contained `throw`. Both use the existing relay. An example Pro shot follows.

```json
{"scheme":"pro","turnId":"turn012","attemptId":"shot001","aimDeg":20,"deviation":-2,"power":0.54}
```

- The server requires the active controller socket, a current turn ID and a finite Pro offset within ±90°. Pro shots also require an attempt ID. The screen checks phase, player, turn and duplicate attempts before applying the shot. Its `putt_accepted` or `putt_rejected` status carries the attempt ID. A preview cannot increment score.
- Practice and calibration use the same sensing pipeline. Neither sends gameplay input. **Send attempts to server** is independently enabled by default. [Phone diagnostics](public/diagnostics.js) send a bounded trace plus scheme, phase, attempt outcome, available profile parameters and measured values. [Server validation](diagnostics.js) limits the trace to 96 rows of relative time, angular rates and optional acceleration. A `[motion]` receipt confirms the diagnostic was handled. Game acceptance is separate.
- **Record attempts locally** retains up to 24 captures in the tab for JSON export. Use these full readings for replay. Downsampled service logs can miss a fast crossing. Turn off server recording when working with private examples.

## Reusing this in another motion game

Start with the two modules [motion.js](public/motion.js) and [pro.js](public/pro.js). They accept plain samples and have no dependency on a browser, sockets, Three.js or Cannon. In a browser, load Motion before Pro. In Node, require Pro directly. Create one reader for each new attempt. Stop consuming the result on the first `ok` because subsequent calls return the latched result.

### Runnable example

From the repository root, simulate one second of steering left by 12°, followed by a 20° pendulum stroke. The profile uses synthetic perpendicular axes. Use the player's calibration in real gameplay.

```sh
node <<'NODE'
const assert = require('assert').strict
const Pro = require('./public/pro')
const profile = {
  bias: [0, 0, 0], axis: [1, 0, 0], twist: [0, 1, 0],
  steering: [0, 0, 1], aim: [0, 0, 1],
  points: [0.24, 0.54, 0.9]
}
const read = Pro.stroke(profile)
const hz = 60
for (let i = 0; i <= hz; i++) {
  read({t: 1000 * i / hz, x: 0, y: 0, z: 12})
}
const omega = 2 * Math.PI / 1.2
let hit
for (let i = 0; i <= hz; i++) {
  const t = 1000 * (hz + 1 + i) / hz
  const x = 20 * omega * Math.cos(omega * i / hz)
  const state = read({t, x, y: 0, z: 0})
  if (state.ok) {
    hit = state
    break
  }
}
assert(hit)
assert(Math.abs(hit.aimDeg - 12) < 0.01)
assert(Math.abs(hit.power - 0.5) < 0.01)
console.log({directionDeg: hit.aimDeg + hit.face, power: hit.power})
NODE
```

### Integration checklist

1. Define a coordinate convention. Normalize units and timestamps once in a device adapter. Reject null or nonfinite rates. Recreate a reader after any source or orientation change. Keep a short ring buffer for stillness and bias.
2. Choose what the player controls before and during the gesture. For a bowling prototype, let pre-swing steering select the lane line, the arc determine ball speed and wrist twist set spin. Keep a separate release rule if the ball leaves the hand away from the starting plane.
3. Capture labeled examples with `Motion.learnSwing(bias)`. Feed one sample at a time, store the first `through` result and create a new reader for the next example. Use `Motion.fitGrip` for three arcade-style strengths. For `Pro.fit`, use `Motion.learnPose(bias)` for the first four warm-ups, with null entries for skipped poses, followed by the nine ordered `Motion.learnSwing` captures. Preserve the labels when changing the sequence.
4. For play, call `Motion.stroke(profile, scale)` or `Pro.stroke(profile, scale)`. The returned function takes one sample. Map `phase`, `power`, `aimDeg` and `face` to previews. For Arcade, supply the separately chosen direction. Use `impactT`, `impactSpeed`, `backswing` and `q` for timing and feedback. The quaternion is relative to stroke start and ordered `[w, x, y, z]`.
5. Adapt the detector to the game's physical action. An overhead throw may need a release-speed peak. A balance game may use continuous tilt without a contact event. Reuse the sampling, neutral pose and orientation math, then replace the golf-specific crossing and power rules. Extract the internal tracker from Motion before using it independently.
6. Keep the game authoritative for score and deduplication. Separate capture, preview, action and diagnostic messages. Keep rate limits, timeouts and cancellation in the input adapter. A retry or reconnect must not create a second action.

## Test before enabling Pro for players

Run `npm test` and the example above. For local two-screen testing, set `DOMAIN` and `PROTOCOL` for the test origin when starting the Node server. The default QR link points to production. For example, `PORT=3062 DOMAIN=localhost:3062 PROTOCOL=http npm start` works for same-machine checks. A physical phone needs a reachable, trusted HTTPS origin that serves both the branch and its Socket.IO endpoint. A phone's localhost points back at the phone.

| Test | Expected result |
| --- | --- |
| Same phone switches Arcade → Pro → Arcade | Hand preferences and calibrations stay independent. Arcade's previous power anchors remain intact. |
| Aim only, then release | Preview returns to its original line. No shot or score change. |
| Straight, left, right and simultaneous face changes | Verify signs on the game screen. The aim stops moving on takeaway. Face continues changing until contact. |
| Extra finger taps AIM, settings or another part of the page | Only the original finger ends the hold. Owner cancellation before contact scores zero. |
| Two players use different schemes | Only the active player's input launches the ball. Replaying the same attempt does not increment strokes. |
| Low-rate device or paused sensor | Compare 30, 60 and 120 Hz replays. A gap over 200 ms cancels. Check sensor readiness after returning to the page. |
| Matched shots on the same flat lie | Compare direction error, missed contacts, false shots, power spread and contact-to-render delay for each mode. Record failures as well as successes. |

Use at least one iPhone and one Android phone, with both grip hands if possible. Test small deliberate tap-ins and a comfortable firm swing. Review misses by phase before adjusting thresholds. A failed aim-to-swing transition and an incomplete return need different fixes.
