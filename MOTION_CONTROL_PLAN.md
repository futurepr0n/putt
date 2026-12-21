# Phone putting • motion control improvement plan

Historical review of `d7a8fbe` on 2026-12-21. See [Arcade and Pro motion controls](MOTION_CONTROLS.md) for the implementation, calibration steps and reuse guide on this branch.

**Fix the dropped hold first.** A second finger can currently end PUTT while the first finger is still down. Preserve HOLD TO AIM and HOLD TO PUTT, add optional guided calibration, then make the return through the starting position feel like contact. The player should hear one click, see the ball leave and finish the swing naturally. Leave ball physics alone until those changes are measured.

## Why PUTT can appear to release early

I reproduced this sequence against the actual [bindHold](public/controller.js#L363) function with simulated touch events on the same button.

| Event | Current behavior | Desired behavior |
| --- | --- | --- |
| Thumb A presses PUTT | Starts a stroke | A owns the hold |
| Finger B also touches PUTT | Calls start again, blocked by the state check | Ignore B |
| B lifts or gets cancelled while A stays down | Clears the shared boolean and calls `stopPutt`, which immediately evaluates the partial stroke | Keep recording A |
| A finally lifts | Ignored because the flag is already clear | End A exactly once |

This reproduces one failure path. A second contact **elsewhere** can instead activate another control or start a browser gesture. Also, the eight-second timeout and automatic detection can reset the button even without a touch event. The phone needs to record the reason to distinguish these cases.

**Quick check today** — in Practice, hold PUTT still with A, tap and release B on the same button within two seconds, then lift A. Repeat with B on the surrounding page and with a short swipe. Watch whether SWING disappears before A lifts. Repeat during a slow backswing. Use the same sequence after the fix.

## What the game measures today

| Step | Implementation | Consequence |
| --- | --- | --- |
| Aim | [Controller](public/controller.js#L69) sends relative heading every 50 ms and a final update on release. [Game](public/js/core/Game.js#L360) anchors this to the current aim. | Preserve the chosen line. The player can reposition the phone to putt. |
| Sense | [Motion handlers](public/controller.js#L144) request a 120 Hz Gyroscope, use DeviceMotion rotation rates or estimate rates from orientation changes. Linear acceleration above 25 m/s² vetoes the attempt. | **Rotation drives power.** Sliding the phone with its orientation fixed can feel like a swing while producing too little angular travel. Requested rate is no guarantee of delivered rate. |
| Detect | [Analyzer](public/swing.js#L66) estimates the dominant rotation axis, integrates angular speed, takes the first 3° excursion as back and interpolates the first return to zero as impact. | Contact is inferred. A reversal alone gives no evidence of a physical collision. |
| Score | [Power and face](public/swing.js#L95) average backswing / 40° and peak speed / 208°/s, apply Soft, Normal or Firm, then clamp to 0–100%. Shaft twist contributes 80% of its angle, capped at ±15°. | [Preview](public/controller.js#L216) uses backswing alone and zero deviation. Tempo and face can change the result substantially. |
| Launch | [Server](server.js#L182) checks the active player. [Game](public/js/core/Game.js#L181) checks phase and player, applies the putt, records a stroke and plays the click. [Course](public/js/course/CourseManager.js#L352) maps power to speed in m/s with `0.3 + 6.7 × power^1.2`. | The game screen owns scoring. A phone sending `throw` does not establish acceptance. Even zero power has a launch speed, so cancel by sending **no throw**. |

The active game loads [js/main.js](public/game.html#L205). Make changes in the modules above, leaving the older `public/game.js` out of this work.

## Reproduced locally

I fed synthetic angular rates into the existing analyzer and ran the controller with a simulated clock, DOM and socket. The reference stroke is a smooth 20° arc at Normal scale, sampled at 60 Hz. These are deterministic examples, not measurements of a player's phone, network or display.

| Input | Current result | Why it matters |
| --- | --- | --- |
| Reference, hold throughout | Contact at 600 ms, `throw` at 783 ms. At 30 and 120 Hz the delays after contact were 267 and 192 ms respectively. | [Auto-finish](public/controller.js#L226) waits 180 ms and checks every third reading. That delay precedes network transit and rendering. |
| Same stroke, release at 600 ms | `throw` at 600 ms, same 50.2% power | [Release](public/controller.js#L233) analyzes immediately. Players can learn to time the button instead of swinging through. |
| Same arc around Y only, the model's shaft axis | 0% preview, **50.2% shot**, confidence 1.0 | [Axis fitting](public/swing.js#L79) downweights Y, then projects unweighted samples. A pure twist still wins. Confidence measures concentration along one axis, including the wrong one. |
| Change one reading 16.7 ms after contact from about −104 to −400°/s | 50.2% → **100%** while holding. Releasing at contact still gives 50.2%. | Maximum absolute rate within ±40 ms lets one sample set the shot. The [flat-green estimate](public/js/ui/ShotEffects.js#L10) jumps from about 4.0 to 18.8 m before course limits. |
| Same 20° arc, half speed vs double speed | Preview 48.9% vs 45.5%, final 37.6% vs 75.3% | The faster stroke previews slightly shorter but launches much farther. |

## First field session

**HTTPS already works.** The production controller returned HTTP 200 with certificate verification enabled. [Health](https://putt.futurepr0n.com/health) reported OK. The checkout on `webapps` matched the reviewed commit. `putt.service` runs from `/srv/apps/putt`, with Node listening over HTTP on port 3010 behind the HTTPS endpoint. The [QR link](public/js/core/SocketManager.js#L85) uses the configured public origin. No certificate installation or restart is needed to test this build. A restart discards [in-memory rooms](server.js#L11).

The browser still needs a secure context and, where supported, a user gesture for [motion permission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static) and [orientation permission](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent/requestPermission_static). Successful HTTPS checks cannot confirm actual sensor delivery.

1. Open [the game](https://putt.futurepr0n.com/) on the big screen, create a room, scan its QR code with the phone and tap **JOIN & ENABLE SENSORS**. Allow the prompts. Record phone model, OS, browser, hand, grip and time zone.
2. Select **Normal**. Start in **Practice**. Keep a secure grip, use small putting arcs with the long edge aligned with an imaginary shaft, and note the screen orientation. Compare a gentle rocking motion with a straight slide. Check the ring, trace and message. Practice stays local.
3. For server summaries, switch **Practice OFF**. On your turn, aim, release AIM, then hold PUTT through a compact back-and-through stroke. Wait for the ball to stop and your turn to return. Space attempts by at least two seconds. Use a test room for accidental-shot checks.
4. Compare five gentle, five medium and five firm attempts per device, alternating hold-through and release near contact. Record intended strength, displayed power, perceived delay, rejection text and ball response. Compare roll only from matched flat lies. Repeat on iPhone Safari and Android Chrome where available.
5. In Practice, try holding still, twist only, backswing then stop, and pausing before starting. Record any false hits or missing data manually. For timing, film the phone and screen together with a visible address reference. Count frames from the return through that mark to first visible ball movement.

To watch current successful live analyses during a controlled session, run from a machine with SSH access.

```sh
ssh webapps 'journalctl -u putt.service -n 0 -f -o cat' | grep -F '[swing]'
```

The available journal contained **zero** `[swing]` entries at review time. [Controller logging](public/controller.js#L244) skips rejected analyses and Practice. [Server logging](server.js#L220) limits each socket to one entry per 1.5 seconds and 4,096 characters per entry. The trace contains reduced time/angle pairs and cannot reconstruct the three raw axes. Keep logs private and strip room and player IDs before sharing. A missing entry alone cannot diagnose permission failure.

## Implementation order

### 1. Give the initiating finger exclusive control

- In [controller.js](public/controller.js#L337), use one active hold shared by AIM and PUTT. On the first eligible `pointerdown`, store the control and `pointerId`, then [capture that pointer](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture). A slide outside the button should keep recording. Ignore all other IDs, including their up and cancel events. A resting palm may already be the primary pointer, so checking `isPrimary` alone is insufficient.
- Only matching `pointerup` releases the hold. Matching [pointercancel](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointercancel_event), unexpected capture loss, page hide or turn loss before commitment should discard the stroke and say why. Clear ownership before releasing capture so normal capture loss cannot finish twice. After a shot, show **Hit · release to reset** and block rearming until release. Capture cannot prevent every system interruption.
- Keep [touch-action](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action) disabled on the [buttons](public/controller.html#L123). Extend it to the grip area before contact, including the ring and margins. Keep the rest of the page scrollable outside play. While held, suppress other controls and their subsequent clicks, including Practice, AIM and scale changes. Preserve name entry outside play.
- Use a separate fallback only where Pointer Events are absent. Track `Touch.identifier` in [changedTouches](https://developer.mozilla.org/en-US/docs/Web/API/TouchEvent/changedTouches), with independent release and cancellation paths. Avoid registering both touch and synthetic mouse starts.
- Log relative time, control, anonymized contact number, owner, active count, capture changes, stroke phase and terminal reason. Distinguish owner release, browser cancellation, timeout, detected impact and turn loss. Omit screen coordinates. Test A sliding off, B lifting first, B pressing AIM, palm resting before A, cancellation and auto-finish followed by release.
- If gripping still interrupts play, offer **Tap to arm one stroke**. Require a brief steady pose after the tap, show an armed indicator and Cancel, expire after eight seconds and disarm after one shot or interruption. Test in Practice first. An optional external button could call the same actions. Keep phone hardware keys out of the required flow.

### 2. Make each test attempt explainable

- **Show sensor readiness separately from connection.** [Permission handling](public/controller.js#L389) requests both permissions together but uses only the orientation result. Keep requests inside the tap, feature-detect each independently and show each outcome. Check `isSecureContext`, fresh heading for AIM and a stream of finite, increasing timestamps for PUTT. Offer retry or touch input when a capability is missing.
- **Verify the axes first.** [DeviceMotion conversion](public/controller.js#L157) currently assigns X/Y/Z from beta/gamma/alpha. The [W3C rotation-rate definition](https://www.w3.org/TR/orientation-event/#devicemotioneventrotationrate) maps alpha/beta/gamma to X/Y/Z. On each device, rotate separately around the short edge, long edge and screen normal, in both directions. Record which field moves and its sign. Test each source independently before changing the adapter. Treat orientation differences as an approximation.
- **Choose a working source.** A created Gyroscope currently suppresses DeviceMotion before the first reading. After an error, `gyroAvailable` can keep the orientation fallback disabled. Select by actual freshness, pin one source per stroke, and cancel and reacquire on a long gap, source loss or app suspension. Report measured Hz and largest gap.
- **Add opt-in diagnostic capture.** Start with a local downloadable JSON file for labeled Practice and live attempts. Include a random attempt ID, model version, mode, scale, intent, source, relative milliseconds, normalized X/Y/Z rates in °/s, optional linear acceleration, onset, apex, crossing, decision, power, face and reason. Limit capture to one hold plus a short baseline. Keep raw data local unless explicitly exported. Exclude names, room codes and persistent IDs.
- **Separate detection from delivery.** Pass the attempt ID through `throw`, relay and targeted game status. Return a reason if `puttBall` fails. Measure crossing → emit and emit → acknowledgement on the phone, receive → first rendered movement on the game screen. Use video for end-to-end timing. Never subtract two devices' independent clocks. If summaries go to the server, allowlist bounded fields and count dropped entries.

### 3. Calibrate the grip and model a 3D swing

Offer **Calibrate my swing** beside Practice. Guide the player on the large screen with a countdown and a phone outline. Record locally only during each step. Use timed prompts so holding a button cannot contaminate the reference recordings. Calibration must never send a live shot.

| Prompt | What to learn | Quality check |
| --- | --- | --- |
| Hold the phone at the imaginary ball for two seconds in your usual grip. | Neutral orientation, gravity direction, gyro bias and noise floor. | Retry if moving or missing samples. Gravity alone cannot set heading. Use AIM for the target line. |
| Move slowly to a comfortable backswing, pause for one second, return to address, then move to follow-through and pause. Repeat twice. | Capture the transitions as well as the poses. Learn the signed swing axis, normal range and location of the return crossing. | Check that both repetitions agree on direction and return near neutral. |
| At address, gently twist the face left, return, then right. | Learn the shaft axis and left/right sign separately from the stroke. | Show the face rotating on screen. Pure twist must leave the power ring empty. |
| Make three gentle, three normal and three firm practice strokes. | Use median backswing and through-speed per group to map this grip to a monotonic power curve. | Retry overlapping groups or keep defaults. Test three additional strokes without refitting. |

**What the 3D view can show.** Integrate bias-corrected angular velocity with measured time steps into a normalized quaternion relative to address. Correct tilt from gravity during still periods and re-zero between swings. Project rotation onto the learned stroke and twist axes. Rotate a virtual shaft around an assumed pivot to draw a club-head arc and mark its return through the ball plane. Label this as an estimated arc. A player moving the phone straight forward with fixed orientation is the key counterexample.

**Test actual translation separately.** Record synchronized orientation and gravity-free acceleration where available. Rotate acceleration into the address frame, remove measured bias and integrate only over short strokes with verified still endpoints. Compare the inferred path against side and front video with known distance markers, including straight slides and rotation in place. Measure position and crossing-time errors on held-out strokes. Small orientation errors cause [inertial position drift](https://www.cl.cam.ac.uk/techreports/UCAM-CL-TR-696.html). Until validated, keep the reconstructed position out of scoring. If accurate absolute position becomes essential, evaluate external visual tracking.

Save only the derived profile locally by grip, handedness, screen orientation, sensor source and model version. Offer Reset and Recalibrate. Fall back to defaults if the source changes or calibration quality is poor. At each PUTT, reset the reference pose without erasing the learned axes.

### 4. Detect one deliberate stroke and commit at contact

1. Keep immediate capture from button down. Use a short rolling baseline before the press to estimate gyro bias when [isStill](public/swing.js#L153) is satisfied. Allow immediate motion without a forced pause. Show one grip diagram and invite a practice arc to learn the swing plane.
2. Track **armed → backswing → forward → contact → finished**. Require travel in the swing plane, a sustained reversal and a return through address. Use calibrated axes when available, otherwise start with X/Z travel and reserve Y for face. Freeze the axis by the apex. Reject twist-only, stationary and incomplete attempts with specific feedback. Retain the 3° threshold initially and measure missed tap-ins.
3. Check crossing on every sample. Interpolate the crossing and estimate forward speed using a short, robust fit to recent angle vs time, rejecting isolated rate spikes before integration. Compare a trailing 40–60 ms window with one extra sample for confirmation. Bound delay and test sparse streams. Freeze power, face and jolt evaluation at the decision. Keep follow-through purely for the trace.
4. Use one commit path for hold and release. Owner release before crossing cancels. After crossing, release cannot rescore. Treat [touchcancel](public/controller.js#L362) for the owner, timeout, disconnect, turn loss and backgrounding before contact as cancellation. Clear the preview. Lock Practice, scale and aim for the attempt. Deduplicate by player, turn and attempt ID on the game screen.
5. Give immediate local contact feedback where vibration is supported. Keep the game click and trail tied to accepted launch. Keep rejection feedback distinct. Use the same trimmed time origin for the [impact dot](public/controller.js#L319) and [trace](public/swing.js#L160) so a pause before moving cannot shift the marker.

### 5. Tune arcade feel against the baseline

- Start with the existing gyro model. Compare the current 50/50 mix with a 70% backswing, 30% speed variant using identical captures. Give gentle strokes more control and limit the speed bonus for flicks. Keep a deliberate firm stroke capable of reaching full power. If labeled straight slides are common, trial gravity-free acceleration as corroboration of forward motion and compare missed shots and false hits. Avoid estimating distance by double integration.
- Keep the locked aim dominant. Trial a ±2° dead zone for shaft twist and a ±5° cap on final deviation. Check left/right signs with both grips. Compare with a straight assist mode. These are starting values for testing.
- Share the swing axis and integration between preview and final scoring. Show a range while only backswing is known, refine on the forward stroke and freeze the final ring at contact. Show the last result separately so a status acknowledgement cannot erase it. Tune the preview on flat ground before changing [physics settings](public/js/config/gameConfig.js#L42).

## Proposed release checks

These targets are starting points. Run the old and candidate analyzers over the same labeled traces before enabling changes in live play.

| Check | Initial target |
| --- | --- |
| Grip | Zero early finishes or setting changes in 20 extra-contact trials on each phone. Owner cancellation before impact always clears the preview without a shot. |
| Calibration | No shots during setup. Correct left/right sign and gentle < normal < firm on fresh strokes. Compare false triggers, power spread and missed putts with calibration off and on. |
| Intent | At least 19 of 20 deliberate strokes fire once per device. Zero shots in 20 negative trials covering idle, twist, interrupted and incomplete holds. Practice never emits `throw` or changes score. |
| Contact | At measured rates ≥60 Hz, 95th percentile crossing → emit ≤50 ms over at least 50 strokes per device. Report video delay separately. Holding and releasing just after contact yield the same shot. |
| Control | Gentle, medium and firm median power increase in order. Repeated medium strokes stay within 10 percentage points of their median for at least 8 of 10 attempts. A single injected spike changes power by ≤5 points. |
| Robustness | Replay 30/60/120 Hz, jitter, missing samples, permission denial, a stalled source and reconnect. No duplicate score or delayed shot on the next turn. Verify two phones in one room. |

Add automated replay tests around the exported `Swing` functions and a fake socket/clock for controller events. [npm test](package.json#L6) is currently a placeholder. Ship diagnostics first, then compare the new detector in Practice behind a switch. Enable live play in a test room only after these checks. Keep the old model selectable for rollback. Schedule any server restart between games, then recheck health, QR join, accepted putt and turn handoff.

## Reproduce the baseline without a phone

Run from the repository root with Node. This replays the analyzer and mirrors the current every-third-sample auto-finish check. Delay is in simulated milliseconds. The two slow/fast cases use the same arc length.

```sh
node <<'NODE'
const S = require('./public/swing.js')
function stroke(axis = 'x', hz = 60, period = 1.2) {
  return Array.from({length: Math.round(hz * period * 0.75) + 1}, (_, i) => {
    const t = i / hz, w = 2 * Math.PI / period
    return {t: t * 1000, x: 0, y: 0, z: 0, [axis]: 20 * w * Math.cos(w * t)}
  })
}
const base = stroke()
const spike = base.map((s, i) => i === 37 ? {...s, x: -400} : s)
for (const a of [base, stroke('y'), spike, stroke('x', 60, 2.4),
                 stroke('x', 60, 0.6), stroke('x', 30), stroke('x', 120)]) {
  const {ok, power, face, impactT, confidence} = S.analyzeStroke(a)
  const preview = S.predictedPower(S.liveBackswing(a))
  let delay
  for (let n = 6; n <= a.length; n += 3) {
    const r = S.analyzeStroke(a.slice(0, n))
    if (r.ok && a[n - 1].t - r.impactT >= S.SWING.followThroughMs) {
      delay = a[n - 1].t - r.impactT
      break
    }
  }
  console.log({ok, preview, power, face, impactT, confidence, delay})
}
NODE
```
