# Sliding gate with a NICE Road 400 motor in Home Assistant

A Wi-Fi relay, a magnetic contact and a small add-on board connect an old sliding gate to Home Assistant and Apple
Home. The motor stays and the original remote still works.

NICE is a brand of its owner. This is an independent project, not affiliated with or supported by the manufacturer.

> **Safety.** There is 230 V inside the motor. Switch off the breaker; if you are not sure, use an electrician.
> Move the gate remotely only when nobody can be in its path: this project adds no obstacle detection. Keep the
> photocell and the stop input of the motor connected. Nothing here closes the gate automatically, on purpose.
> Use at your own risk, see the licence.

## Why a relay alone was not enough

The relay (Shelly 1 Gen4) can be powered with 24 to 48 V DC, but its contact may then switch at most 30 V DC.
The "24 V" output of our control board measured 36.4 V without a load and 35.8 V with the relay connected.
So the relay switches only 12 V, and a PhotoMOS relay rated for 60 V does the contact at the control board.
Measure your own board before you buy anything.

## Wiring

![Block diagram of the wiring](images/wiring-diagram.png)

This is a block diagram, not a wiring plan: it leaves out the ground wires and the terminal names. Take those from the
manuals of your parts.

- The accessory output of the board powers the relay and a 36 V to 12 V converter (R-78HB12-0.5L).
- The relay switches 12 V through a 1 kΩ resistor into the LED of the PhotoMOS relay (Omron G3VM-61DR).
- The output of the PhotoMOS relay acts as a push button for the control board. The terminals are in the manual of
  the motor.
- A magnetic contact (Satel B-3) between the relay input SW and minus reports that the gate is closed.

The current drawn from the accessory output was not measured. Our board allows 100 mA, shared with the photocells.
The relay is an indoor part; how it copes with frost and long-term use inside the motor is not known yet.

## Relay settings

Set these on the bench, **before** you connect the contact and the add-on board. Otherwise the contact or a power cut
could move the gate. After the first power-on at the gate, check that it does not move by itself.

| Setting | Value | Why |
|---|---|---|
| State after power on | off | a power cut must not move the gate |
| Auto off | on, 0.5 s | one command is one short button press |
| Input mode | detached | the contact must not drive the relay |

The same as parameters of the RPC method `Switch.SetConfig`:

```json
{"id": 0, "config": {"initial_state": "off", "auto_off": true, "auto_off_delay": 0.5, "in_mode": "detached"}}
```

Protect the relay with a password, switch off its own Wi-Fi access point and the vendor cloud, and keep it on your
local network.

## Home Assistant

1. Replace the placeholder entities in `gate-cover.yaml` with your own and add the cover. Ours was made in the user
   interface with the same logic; the YAML form was not tested. Check that the contact is `on` when the gate is closed.
2. Hide the raw relay switch and never expose it to Apple Home, a voice assistant or a dashboard: it moves the gate
   without checking its state. For Apple Home add only the cover to the HomeKit Bridge integration.
3. Copy `gate-card.js` to `/config/www` and add `/local/gate-card.js` as a dashboard resource (JavaScript module).
4. Add the card:

```yaml
type: custom:gate-card
entity: cover.gate
travel_time: 16   # seconds, used only for the animation
```

5. `left-open-alert.yaml` sends a message when the gate stays open for 10 minutes.

![The card in six states, with made-up times](images/card-states.png)

Hold the button for 0.6 seconds to move the gate, tap to stop it. To see the card without a gate, open
`card-preview.html` in a browser. With `#test` at the end of the address it runs its test and shows the result in the
title of the tab.

## Known limits

- The only known states are closed and not closed. The movement on the card is an estimate.
- A dashboard opened while the gate is already moving shows it as open.
- Every command is the same pulse (open, stop, close). After a stop half-way, "close" may open the gate.
- Apple Home and the standard Home Assistant control have no real stop button.

## Licence

MIT, see [LICENSE](LICENSE).
