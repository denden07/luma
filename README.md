# Luma Event Camera PWA

Luma is a single application containing the Vite PWA and its local Express API. The
`server/` directory in this project is the API source; the outer `server/` directory
is legacy local-development material and is not part of the deployed application.

## Environment Variables

Create a `.env` file in the root of the `/luma` directory:

```env
# App mode: 'local' or 'production'
VITE_APP_MODE=local

# Leave empty to use Vite's same-origin API proxy locally and the same Vercel domain
# in production.
VITE_API_BASE_URL=

# Local Express API
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/madetogether
PORT=3000
UPLOAD_DIR=./uploads
USE_HTTPS=false
```

## Local Development

### Standard Development

```bash
npm install
npm run dev:all
```

The PWA is available at `https://localhost:5173` and the API at
`http://localhost:3000`. Vite proxies `/api` and `/uploads` to the local API.

Run `npm run db:migrate` before the API for a new database. Use `npm run dev` or
`npm run dev:server` when only one process is needed.

## Packages and orders

The host login links to `/host/packages`, which lists the packages. Customers
proceed to `/host/payment` to select quantities and estimate
camera-only pricing from guests multiplied by photos per guest. Capacities above
2,000 require a custom quote. Customers can add up to 20 packages per order,
enter contact details, and select a configured payment method. Submitting an
order records it as unpaid; it does not transfer money or verify payment. The
customer should send proof through the displayed email or Facebook contact,
including the order reference.

Administrators can configure public proof-of-payment contact details, GCash and
Maya account details and QR images, and bank transfer details under **Payment
settings** in `/admin`. QR changes save immediately; text changes require
**Save payment details**. At least one payment method and one proof-of-payment
contact must be configured before checkout can accept orders. In **Orders**,
administrators can mark payment paid or unpaid and approve an order independently
of payment status. Approval generates one code for every package in the order;
the administrator sends the code manually after confirming payment. A later
order gets a different code. The orders table can be sorted by date, customer,
total, payment status, or approval status across all pages.

Each approved package can create one event. The host chooses the package while
creating the event; its camera guest and photo limits come from the order.
Website-only events have invitation tools and games but no camera; camera-only
events have no invitation tools or games. The bundle includes both. Existing
events and manually generated host codes keep their previous behavior. Guests
of purchased camera events need a connection to register their name so the
purchased guest limit can be checked; they can then use the camera as before.
My Events shows each event's package and its available actions. Host codes are
hidden by default on My Events and the photo dashboard; use the eye control to
show or hide the code, or the copy control to copy it.

Run `npm run db:migrate` before deploying this feature, including on an existing
database. Package ordering and enforcement require the Express API data provider
(`VITE_DATA_PROVIDER=local`); direct Supabase mode does not support purchasing.

## Camera settings

For purchased camera packages, hosts set the opening time, optional closing time,
and filter from the event dashboard after creating an event. Until then the camera
is closed. Before a scheduled camera opens, the host can use **Edit camera schedule & filter**
on its dashboard. The new opening time must be in the future and before any
existing closing time. Changing it does not change the event date or published
invitation. Guests waiting for the camera refresh its schedule periodically,
when the opening time arrives, or when they return to the page. Visitors using
detected social-media or embedded browsers are prompted to open the camera,
invitation, or private RSVP link in their regular browser. Detection is
best-effort; visitors can copy the link or continue in the current app.

The guest camera requests continuous autofocus when the browser and camera
support it. This cannot prevent motion blur; good lighting and holding still
briefly when taking a photo can help.

## Seating plan

From an event card on **My Events** (`/host`), open **Manage invitation** beneath
**View Dashboard**. This opens the
website builder; the invitation sidebar switches between **Website**, **Guest
list**, and **Seating plan** for the same event. On phones, open the menu at the
top to access these sections. Edits remain in the live preview until you click
**Save Draft** or **Publish invitation**. Publishing saves the current draft
before updating the public invitation. Leaving the builder or closing the tab
with unsaved changes shows a warning; leaving without saving discards those
edits. Photo uploads and cover changes still call the API immediately so images
can appear in the preview. Uploads and deletions show progress and a success or
error notification; save the draft to keep photo selections and removals.
Line breaks entered in invitation messages, story, timeline details, gift
instructions, and closing text appear in the preview and published invitation.
New cover, story, gallery, seal, and background images are resized and compressed
in the host's browser before upload. Previously uploaded images are unchanged.
Uploaded story, gallery, seal, and background photos can be permanently deleted
from their pickers. Deletion removes the stored file immediately, including from
R2 when configured, and may affect the published invitation before republishing.
In Step 2, expand or collapse each section, style, or section-order group to
focus on the options you need; save and publish controls remain available.
Under **Background photo**, upload or select a shared photo that stays in place while
guests scroll. The current selection is shown above the uploaded photos. Publish
the invitation to apply the selection to the public link. Remove the current background
without deleting its upload, or use the trash button to permanently delete an uploaded
photo immediately; a photo used by the published invitation may disappear there.
In **Section order and settings**,
turn on **Transparent** for each section that should reveal it, including the cover.
Before a background has been selected or removed, transparent sections use the cover
photo if one is available. The section settings
link back to the background picker. Check the preview for text
readability; removing the photo restores the usual section backgrounds.
Under **Envelope & seal**, customize the animated heading, preview the opening,
and use initials, custom letters, or an uploaded image for the seal. Guests see a themed loading screen followed
by a textured envelope that opens and brings the invitation cover forward on
every visit. If assets fail or take too long, guests can
still open the invitation after 12 seconds; embedded maps load separately. The
loading screen shows the madeTogether camera and refresh guidance while waiting
for selected visible invitation images up to that limit.
Under **Music**, optionally upload an MP3 or M4A (up to 15 MB), preview it,
and choose or remove a track. Save and publish to update the public invitation.
Playback starts when a guest opens the envelope, without waiting for the whole
track; floating controls let them pause or mute it. Browsers or network conditions
may delay or block playback, in which case guests can try the play button.
Uploaded tracks can be deleted from the music list; deletion is immediate and
also affects any published invitation using the track. Run `npm run db:migrate`
before using this feature on an existing database.
Saving and publishing show a dismissible confirmation
banner; failures show an error banner while keeping unsaved edits available.

The builder offers three invitation looks: **Photo Letter** (botanical and
photo-forward), **City Vow** (bold editorial), and **Sunday Heirloom** (warm
and classic). Selection cards show each look; the live preview uses the same
layout as the published invitation. Cover photos, palette, and heading style
remain editable after choosing a look. Section headings can match the heading
style or use a separate style; section text and subheadings have their own font
control. All three controls offer cursive and an elegant script. Global heading and detail sizes range
from 70% to 160% of each template's responsive defaults. Each section can follow
the global typography or use its own fonts and sizes; switching back to global
keeps its custom choices for later. Each template includes entrance and
scroll motion, with ambient details where appropriate; motion is disabled
when the visitor requests reduced motion. Scroll celebrations can appear
anywhere in the invitation, including during section navigation, and are
throttled during continuous scrolling. The cover's RSVP button scrolls to
the RSVP section without changing the invitation URL.
In **Event details**, edit the section title and enter the ceremony first, followed by the
reception; both locations support a map link. Separate **Timeline**, **Clothing
motif & colors**, and **Gift instructions** sections let you add and reorder
timeline events with a time, name, and optional details, pick and display up to six clothing palette colors with optional
names (unnamed colors display as swatches without hex codes), and share
gift preferences. Attire guidance can apply to all guests or specify male and
female attire separately; switching modes retains the text entered in each.
Separate attire can also have male and female palettes; the shared color
guidance and palette remain available in either mode.
Empty optional sections stay hidden until filled in, and
each section can be reordered or hidden from **Section order and settings**.
Timeline events, dots, and their connecting line reveal as visitors scroll,
with motion disabled when reduced motion is requested.
The invitation alternates light and muted section backgrounds in the visible
order, while RSVP and Closing retain their accent colors. In **Texture settings**,
choose a default texture (paper lines, sandy, gritty, cloth, or none) and
optionally choose a different texture and strength for each section. Textures
apply to colored sections and their wave dividers; transparent sections and cover
photos remain untextured. Existing invitations default to paper lines at full strength.
Each non-cover row
in **Section order and settings** has a Wave switch for the divider above it (on by
default), including the divider below the cover. Waves also work with transparent
sections. Adjacent transparent sections share the same background, so their
divider is not visible. The section-wide scroll
dimming has been removed; timeline events still reveal as guests scroll.
The **Countdown** is a separate, reorderable section immediately after the
cover by default. Its date and time initially follow the event schedule and
can be adjusted in the editor; visitors see a live countdown in their local
time zone. The cover remains first, and the countdown can be hidden or moved
among the other sections.
The optional **Digital camera** section starts hidden below RSVP. Enable it in
the editor, customize its title and message, and reorder it like other sections.
It shows a QR code and link to that event's camera; the QR code is generated in
the visitor's browser. Publish the draft to make the section visible.
In **Our Story**, upload or select up to two photos to show a layered collage
below the story text; they fall into place in selection order as guests scroll.
Story and gallery uploads
have separate image libraries. Images already used
in older invitations remain available in their respective sections. After
upgrading an existing installation, run `npm run db:migrate` before starting
the API to add the image destination column and allow envelope seal and
background photo uploads.
The photo gallery offers an interactive collage, a heart collage, the standard
grid, and an automatic carousel. The heart has 18 overlapping photo prints;
use 18 different photos for the fullest variety, or fewer photos will repeat. Other layouts show
up to six photos; additional selections are kept when switching layouts. Guests
can open any photo and navigate the preview with arrows, a swipe, or a mouse
wheel. The interactive collage features the first selected photo among
overlapping prints. The carousel can be paused and respects reduced-motion
preferences. Existing photo strip layouts continue to work until another layout
is chosen.
The **Entourage & sponsors** editor keeps sponsors in a dedicated field group.
On the invitation, sponsors appear after the wedding party within the same
Entourage section; empty groups are not shown. Paper-style panels display the
wedding party and sponsors, with two columns on mobile for both the party
categories and sponsor names. Wedding-party role headings use the selected
section heading font while retaining their existing size.
The preview shows the current draft; publish again after edits to update the
public invitation. The RSVP search button uses the editor's Button label in
both views, and the closing message stays visible at the end of the page.
Every invitation ends with a madeTogether copyright footer, even when the
optional closing section is hidden. Host pages, including invitation management
and the event dashboard, use the same compact copyright footer below their
content.

On a published invitation, a theme-colored circular section menu appears at the top right
after the opening section scrolls out of view. It links to the published,
visible sections and **Back to top**; the editor preview does not show this
menu. While guests scroll, occasional theme-colored confetti and flowers appear
briefly; they are disabled when reduced motion is requested.

Invitation URLs begin with the event's unique ID, followed by an editable title;
republishing an older invitation changes its previous URL, so share the new link.
Shared links use the published invitation names, message, and cover photo;
when no cover is set, they use the default invitation image. Previous custom
share-card settings are ignored. Publish edits to update the shared card.
Messaging apps may cache a previous card and need time or their link debugger
to refresh it.

In **Seating plan**, create tables with a seat
count, search the unassigned guest roster, and choose a table for each guest.
Guests may be moved or unassigned; removing a table leaves its guests unassigned.
If a table exceeds its seat count, the plan warns you but permits the assignment.
Enable **Numbered seats** for tables with a specific seating arrangement, then
enter a seat number for each guest as needed. Seat numbers must be unique within
that table and no greater than its capacity; tables without numbered seats
remain unchanged. Turning numbering off clears the table's seat assignments.
Numbered seats appear in the printed plan and CSV export.
After submitting an RSVP, the receipt and its PDF list only attending guests,
with any table and seat number beside each name.
Use **Add and seat a guest** to create a guest-list entry and place them at a table
in one step, with an optional existing invitation group. The roster's total
counts each guest once.
Invitation-management success and error messages appear as dismissible,
upper-right notifications across the website editor, guest list, and seating plan.
When adding a guest to a group, the individual named-additional-guest and
additional-guest-allowance fields are hidden; use the group allowance instead.
The guest-list overview highlights confirmed attendees first as the food
headcount. It counts every person on the roster, including additional
guests, and separately shows how many have responded,
or are still awaiting a response. Each group member is counted individually;
the RSVP Party total is not repeated in each guest's table row.

Attending RSVP companions and previously unlisted named group attendees appear
in the guest list automatically. The guest list's RSVP relationship column
shows their invitation origin and proxy role without friend numbers; autogenerated
guest names still use friend numbers. The public search list shows only the invitation
holder's name, even when a named additional guest matches the search. The
RSVP modal highlights the total reserved seats; guests first respond for
themselves, then respond for every reserved additional seat. Additional guests
can be marked **Attend all** or **Decline all** at the top of the second step;
these also update the invited guest's response. The selected bulk option reflects
everyone's current responses and clears when they differ.
For a family invitation, add each named member to the group and mark one or
two of them as **RSVP responder** in the guest list. Public RSVP search accepts
the group name or a responder's name, but not the name of a non-responder.
Selecting the group shows every member on the second step, where the responder
can set each person's attendance or use **Attend all** or **Decline all**.
The host can change responders by editing guests; additional-guest allowances
for groups remain available through private RSVP links.
Additional guests
show the invitation's response date in the roster when their attendance is
submitted. Host-named guests consume their reserved seats; unnamed seats can
be named or left as
“Guest name friend #N.” All reserved seats remain on the host roster with
their own attending, declined, or undecided status. If the invited guest
selects “Not attending,” a confirmation offers a proxy choice or declines
all additional seats. If an additional guest attends, the invited guest must
choose an attending guest as their proxy; the roster labels that guest
“Proxy of [invited guest].”
Guests review their complete response before confirming. A saved RSVP then
shows a guest-list receipt with the invitation name, responses, submission
time, and reference, downloadable as a PDF generated entirely in the browser
(including on Android and iOS). Unlisted names instead receive a request
receipt clearly marked pending host review, not guest-list confirmation.
In the guest list's **RSVP settings**, select **Guest list only** to prevent
unlisted visitors from sending requests. They see a name-not-found modal
instead; listed guests can still RSVP. The default **Allow host-review
requests** keeps the existing verification queue available.
On the public invitation, RSVP search, submission, and receipt-download errors
appear in a dismissible upper-right notification; a failed submission keeps
the guest's answers so they can retry.
When RSVP content exceeds the modal height, a visible scroll cue appears before
the guest starts scrolling.
RSVP party totals include only attending guests; declined or undecided reserved
seats are removed from table assignments. Changing an RSVP
reconciles only guests created from that RSVP and their seating assignments.
Use **Print** for a
two-column print-friendly plan (with unassigned guests last) or **Export CSV** for the current assignments and unassigned
guests. Run `npm run db:migrate` after updating an existing installation to add
the seating schema; opening the host guest list or seating plan reconciles
earlier responses.

## Deployment

For a single DigitalOcean Basic Droplet with Caddy, Express, local PostgreSQL,
and Cloudflare R2, see [deploy/README.md](deploy/README.md). Local development
continues to use `npm run dev:all` and local filesystem uploads.

### Vercel Deployment

Create one Vercel project with `luma` as its Root Directory. Vercel builds the PWA,
serves it from `dist`, and routes `/api/*` to `api/index.ts`, which exports the same
Express app used locally. Configure `DATABASE_URL` in Vercel environment variables.
Published invitation paths are also routed through this app to inject per-event
Open Graph and Twitter metadata into the HTML before sharing crawlers read it.

The current filesystem upload adapter is for local development only. Move uploads to
private object storage before production; Vercel function storage is not durable.

### Mobile Testing via LAN

For testing on a physical phone with camera access:

1. Start the dev server:
```bash
npm run dev
```

2. Find your PC's LAN IP address:
   - Windows: `ipconfig` (look for IPv4 Address)
   - Mac/Linux: `ifconfig` or `ip addr`

3. The dev server will show the LAN URL, e.g.:
   ```
   ➜  Local:   http://localhost:5173/
   ➜  Network: http://192.168.1.100:5173/
   ```

4. Access the app from your phone using the Network URL

5. Test event URL: `http://192.168.1.100:5173/e/demo`

### Camera Access on Mobile

Browser camera APIs require HTTPS in production. For local development:

**Option 1: Use the LAN URL directly (may work on some browsers)**
- Some browsers allow camera access on local network IPs

**Option 2: Use a local HTTPS certificate (recommended)**
- Set up a local SSL certificate for development
- Configure Vite to use HTTPS

**Option 3: Use a tunnel (quick testing)**
- Use ngrok, Cloudflare Tunnel, or similar
- Provides temporary HTTPS URL

## Project Structure

```
luma/
├── api/
│   └── index.ts              # Vercel entry point for the Express app
├── server/                   # Local Express API and database migrations
│   ├── app.ts                # Shared Express app configuration
│   ├── index.ts              # Local server listener
│   ├── db/
│   └── routes/
├── public/
│   └── manifest.json          # PWA manifest
├── src/
│   ├── screens/               # Screen components
│   │   ├── Landing.tsx
│   │   ├── NameEntry.tsx
│   │   ├── Camera.tsx
│   │   ├── Developing.tsx
│   │   ├── Uploading.tsx
│   │   ├── Complete.tsx
│   │   └── Message.tsx
│   ├── utils/                 # Utilities
│   │   ├── participant.ts     # Participant management
│   │   └── env.ts             # Environment config
│   ├── assets/
│   │   └── images/
│   │       └── pwa_camera_assets/  # Visual assets
│   ├── App.tsx                # Main app with routing
│   ├── globals.css            # Design tokens
│   └── main.tsx               # Entry point
├── .env                       # PWA and local API environment variables
├── package.json
├── vercel.json
└── vite.config.ts
```

## Features Implemented

### User Flow
- ✅ QR code event access (`/e/{eventToken}`)
- ✅ Name entry (required before camera)
- ✅ Anonymous participant token generation
- ✅ Participant restoration from localStorage
- ✅ Camera preview with device camera
- ✅ Front/rear camera switching
- ✅ Flash toggle
- ✅ Photo capture
- ✅ Shot counter (10 photos per participant)
- ✅ Developing animation
- ✅ Upload progress
- ✅ Completion flow
- ✅ Optional message

### Design
- ✅ Exact color tokens from spec
- ✅ Custom fonts (DM Sans, Caveat, Cormorant Garamond)
- ✅ Mobile-first responsive design
- ✅ Safe area support for notched devices
- ✅ Disposable camera aesthetic
- ✅ Scrapbook-style screens
- ✅ Smooth animations

### Technical
- ✅ React + TypeScript + Vite
- ✅ React Router for navigation
- ✅ localStorage for participant data
- ✅ PWA manifest
- ✅ Local mode indicator
- ✅ LAN server support for mobile testing

## Testing the Flow

1. Visit `http://localhost:5173/e/demo` (or LAN URL on mobile)
2. You'll see the landing screen
3. Click "LET'S TAKE PHOTOS"
4. Enter your name
5. Grant camera permission
6. Take photos (10 shots available)
7. Each photo goes through: capture → developing → uploading → complete
8. After all shots or clicking "I'M DONE", leave an optional message

## Next Steps

To complete the MVP, you'll need to:

1. **Backend Integration**
   - Set up Supabase project
   - Create database schema (events, participants, photos)
   - Implement event join endpoint
   - Implement photo upload to R2/S3
   - Enforce participant and photo limits server-side

2. **Host Dashboard**
   - Event creation UI
   - QR code generation
   - Participant count display
   - Photo gallery

3. **Production Deployment**
   - Deploy to hosting platform
   - Configure production environment variables
   - Set up HTTPS
   - Configure domain

4. **Polish**
   - Add film grain texture
   - Add paper texture overlays
   - Improve animations
   - Optimize images and bundle size
   - Add error handling for network failures

## Available Scripts

- `npm run dev` - Start the Vite PWA
- `npm run dev:server` - Start the local Express API
- `npm run dev:all` - Start the PWA and API together
- `npm run build` - Build for production
- `npm run build:server` - Type-check and compile the local API
- `npm run db:migrate` - Apply the database schema
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint

## Browser Support

- iOS Safari 14+
- Android Chrome 90+
- Modern desktop browsers

## License

Private project
