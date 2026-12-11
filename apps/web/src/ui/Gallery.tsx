import { useState } from "react";
import { AUTHORITY_LEVELS } from "@aihub/shared";
import { Icon } from "../components/Icon.tsx";
import { lookFor } from "../lib/avatar.ts";
import { Badge } from "./Badge.tsx";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Chip } from "./Chip.tsx";
import { Dialog, Drawer } from "./Dialog.tsx";
import { EmptyState } from "./EmptyState.tsx";
import { Face } from "./Face.tsx";
import { Field, TextArea, TextInput } from "./Field.tsx";
import styles from "./Gallery.module.css";
import { IconButton } from "./IconButton.tsx";
import { LevelPill } from "./LevelPill.tsx";
import { Menu } from "./Menu.tsx";
import { MoneyFigure, SpendMeter } from "./Money.tsx";
import { Popover } from "./Popover.tsx";
import { Row } from "./Row.tsx";
import { Select } from "./Select.tsx";
import { Switch } from "./Switch.tsx";
import { Tabs } from "./Tabs.tsx";
import { useToast } from "./Toast.tsx";
import { Tooltip } from "./Tooltip.tsx";

// Every component in one page, in both palettes, for building and checking them. Development only:
// open the app with ?gallery. The sample people and amounts are made up for the page.

const PEOPLE = ["Vera", "Hugo", "Oskar", "Rut", "Sixten", "Linus"].map((name) => ({ name, look: lookFor(`gallery-${name}`) }));

export function Gallery() {
  const [theme, setTheme] = useState<"light" | "dark">(() => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));
  const [dialog, setDialog] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState("ledger");
  const [model, setModel] = useState("haiku");
  const toast = useToast();
  const flip = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    setTheme(next);
  };

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>Components</h1>
        <Button onClick={flip}>{theme === "dark" ? "Show day" : "Show night"}</Button>
      </header>

      <section className={styles.section}>
        <h2>Buttons</h2>
        <div className={styles.line}>
          <Button variant="primary">Order for 612 kr</Button>
          <Button>Move review to 11:00</Button>
          <Button variant="quiet">Undo</Button>
          <Button size="s">Pause</Button>
          <Button disabled>Saving…</Button>
          <IconButton label="Show the staff list">
            <Icon name="list" size={18} />
          </IconButton>
          <IconButton label="Close" size="s">
            <Icon name="close" size={16} />
          </IconButton>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Marks</h2>
        <div className={styles.line}>
          <Chip>Household</Chip>
          <Chip tone="plain">Inbox</Chip>
          <Badge count={2} tone="ask" label="asks waiting" />
          <Badge count={14} label="unread" />
          {AUTHORITY_LEVELS.map((level) => (
            <LevelPill key={level} level={level} />
          ))}
        </div>
        <div className={styles.line}>
          {PEOPLE.map((person) => (
            <Tooltip key={person.name} content={person.name}>
              <span tabIndex={0}>
                <Face look={person.look} size={40} label={person.name} />
              </span>
            </Tooltip>
          ))}
        </div>
        <div className={styles.line}>
          <MoneyFigure usd={1.84} />
          <MoneyFigure usd={0.004} />
          <SpendMeter spending={{ day: "2026-12-11", todayUsd: 1.84, dailyCapUsd: 5, plans: [] }} />
          <SpendMeter spending={{ day: "2026-12-11", todayUsd: 5, dailyCapUsd: 5, plans: [] }} />
        </div>
      </section>

      <section className={styles.section}>
        <h2>Card and rows</h2>
        <Card title="Asks" actions={<Button size="s">Answer all</Button>}>
          <Row leading={<Face look={PEOPLE[5]!.look} size={28} />} meta="612 kr" trailing={<Button size="s" variant="primary">Order</Button>}>
            Linus wants to order this week's groceries
          </Row>
          <Row leading="08:09" onClick={() => toast({ title: "Opened the receipt" })} label="Open the receipt">
            Vera gave Rut the domain renewals
          </Row>
          <Row leading="06:41" meta="$0.21" trailing={<Button size="s" variant="quiet">Undo</Button>}>
            Oskar filed 23 newsletters
          </Row>
        </Card>
      </section>

      <section className={styles.section}>
        <h2>Overlays</h2>
        <div className={styles.line}>
          <Button onClick={() => setDialog(true)}>Open a dialog</Button>
          <Button onClick={() => setDrawer(true)}>Open a drawer</Button>
          <Popover trigger={<Button>Open a popover</Button>} label="What the cap covers">
            <p className={styles.small}>Model use and purchases, across everyone. At the cap, work waits until you raise it.</p>
          </Popover>
          <Menu
            trigger={<Button>Open a menu</Button>}
            items={[
              { id: "pause", label: "Pause Hugo", onSelect: () => toast({ title: "Paused Hugo" }) },
              { id: "move", label: "Move to Household", onSelect: () => undefined },
              { id: "go", label: "Let Hugo go", onSelect: () => undefined, destructive: true },
            ]}
          />
          <Button onClick={() => toast({ title: "Archived 14 newsletters", detail: "Oskar, under Inbox", action: { label: "Undo", onClick: () => undefined } })}>Show a toast</Button>
        </div>
        <Dialog
          open={dialog}
          onOpenChange={setDialog}
          title="Order for 612 kr?"
          description="Linus, under Household. Mathem, delivery Saturday."
          footer={
            <>
              <Button onClick={() => setDialog(false)}>Not this week</Button>
              <Button variant="primary" onClick={() => setDialog(false)}>
                Order
              </Button>
            </>
          }
        />
        <Drawer open={drawer} onOpenChange={setDrawer} title="Hugo" description="Morning brief, Prepare">
          <EmptyState title="No receipts yet" detail="Hugo's first run is at 06:00." />
        </Drawer>
      </section>

      <section className={styles.section}>
        <h2>Form</h2>
        <div className={styles.form}>
          <Field label="Name" hint="What everyone calls them.">
            {(props) => <TextInput {...props} defaultValue="Hugo" />}
          </Field>
          <Field label="Instructions" error="Write at least one sentence.">
            {(props) => <TextArea {...props} rows={3} />}
          </Field>
          <Field label="Model">
            {(props) => (
              <Select
                {...props}
                label="Model"
                value={model}
                onValueChange={setModel}
                options={[
                  { value: "haiku", label: "Claude Haiku, $1 per million in" },
                  { value: "sonnet", label: "Claude Sonnet, $3 per million in" },
                ]}
              />
            )}
          </Field>
          <Switch checked={on} onCheckedChange={setOn} label="Work at weekends" />
        </div>
      </section>

      <section className={styles.section}>
        <h2>Tabs and empty state</h2>
        <Tabs
          label="Hugo"
          value={tab}
          onValueChange={setTab}
          tabs={[
            { id: "ledger", label: "Ledger", content: <EmptyState title="No receipts yet" detail="Hugo's first run is at 06:00." action={<Button>Run now</Button>} /> },
            { id: "mandate", label: "Mandate", content: <p className={styles.small}>Morning brief: read the calendar and the inbox, and write the day's plan.</p> },
          ]}
        />
      </section>
    </main>
  );
}
