# Cargonova user manual

Cargonova follows a shipment from the customer's email to the final accounts. It reads requests, prepares the quote and the offer, and always tells you the next step. **Nothing is ever sent to the customer automatically**: you check the offer and send it.

In the app, the main sections open with an animation showing the screens or the diagram. It starts by itself when you reach it; use the buttons below it to pause, watch again or go step by step.

## At a glance

1. A customer emails you. The app opens the shipment file, works out the price and prepares the PDF offer.
2. You check the price and the details, then send the offer.
3. The customer accepts from the link in the PDF, or you record their confirmation.
4. The file moves through 15 steps: booking, documents, transit, invoices, closing.

### What is real and what is simulated

| Feature | Status |
|---|---|
| Reading emails, shipment files, quotes, PDF offers | Real, once Gmail and an AI service are connected |
| Aircraft and ship positions on the map | Real. Ships need a paid key |
| Exchange rates | Real, updated online |
| **Carrier freight rates** | **Simulated**: made-up rates, for testing only |
| **CargoWise** | **Simulated**: made-up bookings, documents and invoices |

Made-up data always carries the *Simulated data* label. An offer built on simulated rates is marked as a test: **do not send it to a customer**. Enter the real rate in the quote first.

## First-time setup

You need an administrator account. Open *Settings* and go through these points in order.

1. **Letterhead and offers**: company name, address, logo and above all the **Country** of your office, two letters (CH, IT…). If you don't change it, CH applies. It decides whether a shipment is import or export.
2. **LLM providers**: at least one active key. Without one, emails are read by a rule-based reader, which is less accurate, and PDFs are not read.
3. **Incoming mail**: press *Connect Gmail* and accept both permissions, reading and drafts.
4. **Pricing parameters**: margin, fixed surcharge, exchange rate markup and offer currency.
5. **External connections**: tracking keys, and CargoWise and carrier credentials.
6. **Users**: create an account for each colleague. They get a temporary password and change it when they first sign in.

## From email to offer

The app checks Gmail every minute and processes one email at a time. It usually takes a few minutes.

### What it does on its own

1. Recognises work emails. Newsletters and personal emails stay in Gmail and their content is not saved here.
2. Reads the text and the attached PDFs: up to 3 per email, 5 MB in total.
3. Opens the file with customer, route, goods, weights and Incoterm.
4. Works out the quote with the lowest rate and your margin.
5. Generates the numbered PDF offer.

### The first human step

When the request is complete, your first job is to **check the offer and send it**. Until the carriers are connected, you must enter the real freight rate first.

| Case | What to do |
|---|---|
| Mode, route, weight or dimensions are missing | Complete the details in the file. The email's outcome tells you what is missing |
| Dangerous goods (ADR) | Prepare the quote by hand |
| Request not recognised | Give it the `cargonova` label in Gmail |
| Agent's quotation without an offer or file number | Open it in the Inbox and press *Use in quote* |
| Reply with an offer or file number | Nothing: it is linked to the right file automatically |

If an agent replies quoting the offer or file number, the app reads the rates. If the quote was using simulated rates, it updates the quote and issues a new revision. If there was already a real price, it leaves it alone.

### How much it should do by itself

In *Settings → Incoming mail* you choose between three levels:

- **File, quote and offer**: does everything up to the offer for you to check. This is the initial setting.
- **Draft file only**: fills in the details and stops.
- **Read only**: shows the emails in the Inbox; you open the file.

*Let the AI assess unknown senders too* finds more requests, but also sends your personal emails to the AI service. It is off by default.

## New request

Use it for a request that came in another way, such as WhatsApp or a phone call.

1. Paste the text and press *Read the request*.
2. Check the form. The orange box lists what is missing.
3. Press *Open the file*. You can do this even with incomplete details.

## Import or export

The app compares the **country of your office** with the origin and destination.

| Route | Office in Switzerland (CH) | Office in Italy (IT) |
|---|---|---|
| Shanghai → Zurich | Import | Import |
| Milan → Shanghai | Export | Export |
| Milan → Zurich | Import | Export |
| Shanghai → New York | To be defined | To be defined |
| Milan → Rome | To be defined | To be defined |

- If the email arrives at an address starting with `import` or `export`, such as `import@…`, that wins over the route.
- To correct it: shipment file, *Details* tab, *Direction* field.
- Changing the country only affects new files.
- The direction decides which customs mandate the offer asks for: check it before sending.

## Quote

Open it from the menu, or from a file with *Calculate quote* or *Requote*. You can only save it if you opened it from a file.

### Where the costs come from

- **An agent's quotation**: paste the email and press *Import cost lines*. Existing lines are replaced.
- **Search rates**: only shows simulated rates for now.
- **Request to agents**: from the file's *Rates* tab, see below.
- **By hand**: *New line*, or *Add the 3 lines* for air freight (freight, arrival handling, delivery).

### Asking agents for rates

First add your agents in *Agents*. Then, in the file at step 2:

1. Press *Ask the agents*. The *Rates* tab opens.
2. Check the mode (air, sea, road, rail or express) and the date to reply by.
3. The app selects suitable agents. If there are past prices on the same route, the cheapest come first. You can change the selection.
4. Press *Prepare the emails*, read them and send. Without Gmail they open in your email program.
5. Replies, including PDFs, go into the *Price comparison* together with carrier rates. Press *Use* on the price you choose.

- The emails do not contain the customer's name or your prices. The goods description comes from the request: check it.
- The `RN-…` code in the subject links the reply to the file: do not remove it.
- **Best price** is the lowest among the most complete quotations. A price without destination charges does not beat one that includes them.
- With *Use the best price automatically* the choice is made once everyone has replied, or after the deadline. It only applies if the mode is set and there is no real price yet. You always send the offer to the customer yourself.

### How the price is built

1. Each rate is multiplied by its basis: chargeable kg, m³, unit, flat amount or percentage. If the result is below the minimum, the minimum applies.
2. Costs in foreign currency are converted at the day's rate plus the markup.
3. The percentage margin and the fixed surcharge are added.

The **chargeable weight** is the higher of gross weight and volumetric weight:

| Mode | 1 m³ counts as |
|---|---|
| Air | 167 kg |
| Express | 200 kg |
| Road | 333 kg |
| Rail | 500 kg |
| Sea LCL | 1,000 kg |
| Sea FCL (full container) | Not applicable |

The margin is for internal use only. In the offer the customer sees lines that already include it, as shown in *What the customer sees*.

## Offer and acceptance

From the file, *Offer* tab:

1. Check validity, transit time and notes, then press *Generate offer*.
2. Press *Prepare email*. With Gmail connected, choose *Create draft in Gmail*: the draft already has the PDF attached and you send it from Gmail. Without Gmail you download a file to open in Outlook, Apple Mail or Thunderbird.
3. If the price changes, generate a new revision. The number stays the same and the link in the previous version stops working.

**The customer accepts from the link**: the app records the confirmation, shows a notice and saves the contacts left by the customer in the notes.

**The customer accepts by email or phone**: press *Mark as accepted*.

The PDF offer, the email text and the customer's confirmation page are in Italian, whatever language you choose for the app.

## The 15 steps of a file

A step can only be closed when the required details and documents are there. The orange items show what is missing: tap one to add it.

| Phase | Step | What it takes to close it |
|---|---|---|
| 1. Quotation | 1 RFQ analysis | Customer's request, customer, mode, origin, destination, weight |
| | 2 Rate request | Nothing mandatory |
| | 3 Formal offer | PDF offer and Incoterm |
| 2. Booking | 4 Opening the file | Order confirmation. The file number is generated automatically |
| | 5 Carrier booking | Booking confirmation, reference, ETD |
| | 6 Pickup order | Pickup order |
| 3. Documents and customs | 7 Cargo documents | Commercial invoice and packing list |
| | 8 Transport document cross-check | Draft B/L, AWB or CMR |
| | 9 Customs declaration | EAD |
| 4. In transit | 10 Sending the pre-alert | Pre-alert |
| | 11 ATD tracking | Actual departure date (ATD) |
| | 12 Delivery and POD | Signed POD and actual arrival date (ATA) |
| 5. Invoicing | 13 Supplier invoices | Supplier invoice and confirmed check |
| | 14 Customer invoice | Invoice to the customer |
| | 15 Profit & Loss | Nothing mandatory. Closes the file |

- When the customer accepts, steps 1 to 3 close automatically if nothing is missing.
- *Acceptance* and *order confirmation* are different things: the second opens the file at step 4. If it comes by email or phone, press *Record confirmation and open*.
- Steps 8, 13 and 15 are always closed by a person.
- *Reopen* reopens the step and all the following ones. Details and documents are kept.

### The tabs of a file

- **Details**: customer, route, weights, dates and tracking.
- **Rates**: requests to agents and price comparison.
- **Offer**: revisions, PDF and email to the customer.
- **CargoWise**: events received and documents to sync.
- **Documents**: upload PDFs, images or text up to 15 MB. The AI reads the data.
- **Finance**: costs and revenue, planned and actual, and the invoice check.
- **Drafts**: emails written by the AI for missing details, pickup, pre-alert and updates. They use the language of the customer's request. Read them before sending.

## Tracking on the map

The map appears at the top of the file when a position is available. To turn it on, go to the *Details* tab, *Tracking* box: enter the code and press *Track on the map*.

| Transport | What to enter | Key in Settings |
|---|---|---|
| Aircraft | Flight number, e.g. TG970. The AWB alone is not enough | adsb.lol, recommended and free |
| Ship | MMSI, 9 digits | Open Waters, required. Business use is paid |
| Truck | Not available | No public source |

- The search starts at departure and ends when you record the actual arrival (ATA).
- With the file open it updates every 2 minutes for aircraft and every 5 for ships, otherwise every half hour.
- The signal can be missing in mid-ocean: the last known position stays, with its age.
- Some airlines transmit a code that differs from the flight number. In that case the aircraft cannot be found.
- The same flight often leaves every day: check that the dates in the file are right.

## Invoices and margin

In the *Finance* tab:

1. Record each invoice you receive with *Add line*. Mark unplanned costs, such as storage, as *Extra*.
2. Read the *Supplier invoice check*. Red items block you, such as an invoice recorded twice. Orange items need a look, such as a difference from the quote.
3. Press *Confirm the check*. If you add or remove an invoice afterwards, you have to do it again.

The **quoted margin** is the offered price minus the planned costs. The **actual margin** is what you invoiced the customer minus the invoices received.

## Customers

Profiles are created automatically from requests. The app recognises a customer by email address, company domain and company name. The profile holds the history, emails, files, offers, contacts and notes.

- If a customer appears twice, open it and use *Merge into another customer*. **This cannot be undone.**
- Emails you send from Gmail are not read, so they do not appear in the history.

## Agents

The records of who gives you prices: name, email, language, modes, countries covered and notes. On a phone, open it from the *Customers* page.

- **Adding**: with *Add agent*, or from a quotation in the Inbox with *Save as agent*. Changes are made by an administrator.
- **Email only**: if you leave the name empty, the app reads the website of the email's domain and fills in name, modes and office countries. Check them: you can correct them at any time.
- **More addresses**: one main email, which requests go to, and other addresses the agent may reply from.
- **Profile**: requests sent, prices received, routes already quoted and the agent's emails.
- **Information from the website**: the app reads the agent's website on its own and extracts modes, routes, offices, services, certifications and contacts. If you entered the name yourself, modes and countries go into the profile only if you answer *Yes, add*; with *Ignore* the app stops suggesting them, and you can still add them by editing the profile. With public mailboxes (gmail, qq, 163) enter the website yourself and press *Look up information*.
- **Inbox**: the *Agents* category collects emails from saved agents and all quotations.
- An agent's emails do not open files on their own. If an agent asks you for a price, open the file yourself from their email.
- An agent is recognised by the exact email addresses in the profile.
- Here you also choose how many agents to preselect and whether to use the best price automatically.

## Settings

- **Incoming mail**: Gmail connection and level of automation.
- **Letterhead and offers**: company details, office country, logo, terms and validity.
- **External connections**: simulators, CargoWise and carrier credentials, tracking keys. Saving the CargoWise and carrier credentials **does not start the data exchange yet**: the connection has to be built first.
- **LLM providers** and **Who does what**: which AI models to use for each task.
- **Pricing parameters**: values suggested in every new quote.

Saved passwords and keys cannot be read back, only replaced or removed.

### Who can do what

- **Operator**: emails, files, quotes, offers, customers.
- **Administrator**: also settings, connections and users.

## Language and appearance

The app speaks Italian and English. At first it follows your device's language: Italian if it comes before English in your preferred languages, otherwise English.

To choose yourself, use the menu with the two languages at the bottom of the sidebar, on the sign-in page or in your profile. The choice applies to that device. Save your work first, because the page reloads.

The theme can be light, dark or automatic: automatic follows your device. You choose it in the same places as the language; on the phone there is also the moon or sun button at the top. It applies to that device and does not reload the page. Printing is always light.

Emails, customer data, summaries written by the AI and documents meant for the customer are not translated.

## When something goes wrong

| Problem | What to check |
|---|---|
| Emails are not arriving | *Settings → Incoming mail*: look at the last check. If Google revoked access, press *Reconnect* |
| A request does not appear | Give it the `cargonova` label in Gmail |
| "Read without AI" | The key of an AI service is missing: details may be incomplete |
| The offer is marked as a test | It contains simulated rates. Enter the real ones and generate a new revision |
| *Complete step* is greyed out | The details or documents listed in orange are missing |
| The map does not appear | Check the flight number or MMSI, the dates and the keys. The reason is shown below the header |
| Import and export are swapped | Check the *Country* in the letterhead |
| Too many sign-in attempts | The account unlocks by itself at the time shown |

Next to the fields you will find a **?**: hover over it, or tap it on a phone, for a short explanation.

## Glossary

- **AWB**: air waybill.
- **B/L**: bill of lading, the sea transport document.
- **CMR**: road consignment note.
- **EAD**: export accompanying document (DAE in Italian).
- **ETD / ETA**: estimated departure and arrival.
- **ATD / ATA**: actual departure and arrival.
- **Incoterm**: delivery terms, meaning who pays for transport and how far.
- **LCL / FCL**: shared or full container.
- **MMSI**: a ship's 9-digit radio code.
- **POD**: signed proof of delivery.
- **Pre-alert**: notice to the destination agent with the documents.
- **RFQ**: request for quotation.
- **UN/LOCODE**: 5-letter code of a port, airport or city.
