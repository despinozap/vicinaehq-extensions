# Todo Sync

A [Vicinae](https://github.com/vicinaehq/vicinae) to-do list whose tasks live in a remote task API, so they are the
same on every device. It shows due dates, priorities and notes, and keeps every task, including completed ones.

## Setup

Open the extension preferences and fill in:

| Preference  | What it is                                                                    |
| ----------- | ----------------------------------------------------------------------------- |
| Project URL | Full API URL of the project, e.g. `https://tasks.example.com/api/projects/12` |
| API Key     | Project API key, sent as `Authorization: Bearer <key>`                        |

Nothing is stored in the extension itself; the key stays in Vicinae's preferences. The URL must use `https://`
(plain `http://` is accepted only for `localhost`), and redirects are refused so the key is never sent elsewhere.

If the key expires (`401 API key expired`) or is rejected (invalid, revoked or disabled), the list is replaced by a
screen that says which one it is, with an action to open the preferences and paste a new key.

## Features

- **Sections by due date** - Overdue, Today, Upcoming, No Due Date and Done
- **Sorted for you** - dated sections by due date, then priority; No Due Date by priority, then your own order;
  Done by completion time
- **At a glance** - priority tag, due date (red when overdue) and a notes icon on each task
- **Details panel** - notes rendered as Markdown, plus status, priority, due date, reminder and timestamps
- **Quick add with shortcuts** - type a task in the search bar and press `Enter`; the same works in the `Add Todo` command
- **Full editing** - title, notes, due date and time, priority and reminder
- **Set due date / postpone** (`Ctrl+T`) - 1, 3, 6 or 24 hours from now, always rounded up to the next half hour, or this evening (18:00), tonight (21:30) or tomorrow morning (09:00), all in timeline order
- **Hide completed tasks** - the choice is remembered
- **Works offline** - the last list is shown instantly and refreshed in the background; without a connection you
  still see your tasks

## Quick add shortcuts

`Call Ana !urgent @tomorrow 15:00` creates "Call Ana", urgent, due tomorrow at 15:00. The "Add" row previews what was
understood before you press `Enter`.

| Shortcut                                  | Meaning                                        |
| ----------------------------------------- | ---------------------------------------------- |
| `!urgent` `!high` `!normal` `!low`        | Priority (also `!u` `!h` `!n` `!l`)            |
| `!!!` / `!!`                              | Urgent / high                                  |
| `@hoy` `@today`                           | Today at 18:00 (next full hour if later)       |
| `@mañana` `@tomorrow` / `@pasado`         | Tomorrow / the day after, at 09:00             |
| `@viernes` `@fri` (any weekday, es or en) | The next one, at 09:00                         |
| `@25/12` `@25/12/2027`                    | That date at 09:00 (next year if already past) |
| `@15:00` `@3pm` `@15h`                    | Today at that time, or tomorrow if it is past  |
| `@mañana 15:00`                           | A day followed by a time                       |

Anything not recognised stays in the title, so `email@example.com` or `@someone` are left alone.

## Usage

| Action                 | What it does                                     |
| ---------------------- | ------------------------------------------------ |
| Type + `Enter`         | Adds the typed text as a new task                |
| `Enter` on a task      | Marks it as done / pending                       |
| `Ctrl` + `E`           | Edits the task                                   |
| `Ctrl` + `N`           | New task with all fields                         |
| `Ctrl` + `P`           | Sets the priority                                |
| `Ctrl` + `T`           | Sets a due date                                  |
| `Ctrl` + `D`           | Shows or hides the details panel                 |
| `Ctrl` + `H`           | Shows or hides completed tasks                   |
| `Alt` + `↑` / `↓`      | Reorders a task without due date (same priority) |
| `Ctrl` + `X`           | Deletes the task (asks first)                    |
| `Ctrl` + `Shift` + `X` | Deletes all completed tasks (asks)               |
| `Ctrl` + `R`           | Reloads from the server                          |

## API

The extension expects these endpoints, all authenticated with the project key:

| Method   | Route                             | Used for             |
| -------- | --------------------------------- | -------------------- |
| `GET`    | `/api/projects/:id/tasks`         | Listing tasks        |
| `POST`   | `/api/tasks`                      | Creating a task      |
| `PATCH`  | `/api/tasks/:id`                  | Editing / completing |
| `DELETE` | `/api/tasks/:id`                  | Deleting a task      |
| `PATCH`  | `/api/projects/:id/tasks/reorder` | Saving the order     |
| `DELETE` | `/api/projects/:id/tasks/done`    | Clearing completed   |

## Development

```sh
npm install
npm run dev
```
