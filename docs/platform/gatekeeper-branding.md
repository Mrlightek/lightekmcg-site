# Lightek / Gatekeeper brand identity

<img src="../../public/lightek/brand/gatekeeper-master.png" width="320" alt="Gatekeeper, the kneeling sapphire guardian with a Lightek staff">

This owner-approved modern reconstruction of Marlon Henry's original Cre8tnHavic figure is Gatekeeper's identity. The black hood, visible eyes, kneeling posture and staff are intentional. The silver L and sapphire lightning crown are the proposed Lightek mark. These assets are Lightek project artwork; the design is not a claim of a registered trademark.

## Brand signature

**It's Lightek or it's nothing**

Owner-approved Lightek brand slogan. Keep its exact wording and apostrophes. Use it as a signature on Lightek-owned startup, dashboard, authentication and Cloud OS welcome surfaces, without replacing operational status messages or overriding customer/agency white-label branding. It complements, rather than replaces, GATE — Greater Achievements Through Excellence.

## Canonical assets

- [Full transparent master](../../public/lightek/brand/gatekeeper-master.png)
- [Four-second animated GIF](../../public/lightek/brand/gatekeeper-animated.gif)
- [Application emblem](../../public/lightek/brand/gatekeeper-icon.png) · [ICO](../../public/lightek/brand/gatekeeper.ico) · [ICNS](../../public/lightek/brand/gatekeeper.icns)
- [16:9 boot artwork](../../public/lightek/brand/gatekeeper-boot.png)
- Terminal art: `lib/lightek/brand/guardian-panel-*.ansi` (compact/full 256-color and truecolor) and the intentionally drawn monochrome `guardian-compact.txt`.

Use the static artwork by default, particularly in reduced-motion contexts. The animated artwork is an optional branding asset, not a readiness indicator. The default platform sign-in and Dashboard show the emblem while explicit agency and site brands remain intact. Gatekeeper Infrastructure and Cloud fleet have their own guardian header; the default PWA icons derive from the emblem. Nevaeh remains the reasoning identity; Gatekeeper enforces policy.

## Native-only startup

From the repository root, with the existing development prerequisites:

```sh
export LIGHTEK_VAULT_MASTER_KEY_FILE="$HOME/.lightek-vault-dev.key"
LLM_ENABLED=false bin/dev
```

The startup banner is a two-column Gatekeeper portrait/status panel. It fits a standard 80×24 macOS Terminal in 18 lines, including the border; 99×31 or larger gets a full-body portrait. The Gatekeeper portrait is a hand-authored terminal engraving, drawn as layered curves referencing the approved artwork. Unicode Braille pattern cells provide a 2×4 dot grid per character, rather than the earlier 1×2 rectangular pixels; the compact 29×16-cell artwork uses a 58×64 sampling grid with sapphire outlines, silver staff, luminous eyes and dark negative space. The full version uses 80×88 dots. The fixed layout and status text remain unchanged. Palette and truecolor assets use matching dark backgrounds. It falls back to a hand-drawn ASCII guardian when colors or UTF-8 are unavailable; if a terminal font cannot display the engraving, use `LIGHTEK_TERMINAL_ART=ascii`. Very narrow or short terminals and redirected logs show plain status lines instead. Ruby stdout may report a nil encoding; the renderer checks the process default external encoding before falling back. The artwork does not imply readiness. `NO_COLOR=1` disables color; `LIGHTEK_BOOT_BANNER=0` skips the banner. No external rendering tool or model is required at startup.

Preview the banner without starting the services:

```sh
LLM_ENABLED=false ruby -r ./lib/lightek/boot_banner -e 'Lightek::BootBanner.print!(environment: "development")'
```

To rebuild the color assets from the hand-authored curve source, run `python3 script/lightek/build_guardian_terminal_art.py` in a build environment with Pillow installed. The shipped assets are precomputed, so Ruby startup does not require Python or Pillow. The next Cloud OS branding build also receives the clarified monochrome guardian for console/MOTD usage.

## Lightek Cloud — owned Ubuntu image candidate

The image recipe creates a branded **Ubuntu-based QCOW2** for Lightek-owned development nodes; it is not a new independently maintained Linux distribution. Ubuntu's package repositories, distribution identification and security updates remain intact. The builder never writes the input disk, makes no network requests from the guest, and includes no shared credentials, Vault keys, cloud API secrets, agent tokens or enrollment. It applies a graphical GRUB background where the guest supports it, a console sign-in message and a MOTD. Serial-only/cloud boot configurations may not show graphical GRUB. It does not disable serial output or change boot order.

### Build on a Linux build host

1. Download an official Ubuntu Server cloud image (QCOW2) for the target architecture (amd64 for the Intel UTM VM) from [Ubuntu Cloud Images](https://cloud-images.ubuntu.com/). Verify the upstream signed checksum manifest using the trusted Ubuntu signing key before selecting the SHA256 for the image. Use a supported Ubuntu release; do not customize an already enrolled or previously booted disk.
2. Install build tools on a disposable Ubuntu Linux build host (not on the production node):

   ```sh
   sudo apt-get update
   sudo apt-get install qemu-utils libguestfs-tools python3
   ```

3. In the checkout, supply your verified 64-digit SHA256 and a nonexistent output path:

   ```sh
   script/lightek/build_owned_ubuntu_image.sh ubuntu-server-cloudimg-amd64.img VERIFIED_SHA256 lightek-cloud-dev-amd64.qcow2
   ```

   The official source filename may end in .img; the builder checks its actual QCOW2 format. Save the output SHA256, upstream image digest and repository commit in the image release record.

4. In UTM, create a new Linux VM with the correct architecture and import the new QCOW2 as its disk. Use a **separate** cloud-init NoCloud seed configured with your own public SSH key and unique hostname/instance-id. Do not put private keys or passwords in the template. Official cloud images generally use key-based SSH; follow the cloud-init login instructions. Use a private test network. Remove any installer ISO so the VM will boot from its disk.
5. Verify boot, SSH, console/MOTD, original Ubuntu identity, package updates and absence of baked-in credentials. In Dashboard → Infrastructure → Lightek Cloud, register this owned server and enroll its device agent using the existing per-node workflow; verify the actual monitoring observations separately. Do not treat a branded VM as an enrolled or authorized machine.

### Status and release gate

The source recipe is not a published or verified bootable image. Before tagging or distributing an image, record a real UTM boot/SSH/agent enrollment acceptance receipt; verify architecture, cloud-init, allowed operations and recovery. Promote only through the existing develop → staging → tagged release policy. Do not deploy from main or a branding PR.

The maintained AppKit desktop application is currently on `studio/standalone-desktop`; use its corresponding branding change rather than blindly merging unrelated desktop work into develop.

## Linux native package and HTTP error identity

See [Lightek Cloud OS development alpha](../../packages/lightek-linux/README.md) for a fresh UTM installer route, the package-backed QCOW2 build, static error fallback pages, and the native service package recipe. The clean image contains no shared credentials or enrollment state.
