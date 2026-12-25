# Bruno requests

Sample API requests for [Bruno](https://usebruno.com), with checks on the responses.

## Setup

1. In the project folder, run `npm run load-db`, then start the server with `node apiServer.mjs`
1. In Bruno, choose **Open Collection** and pick this `bruno` folder

`npm start` turns off permission checks, so everything works except the refusals in "5 Permissions".

## Running requests

- **One request:** Open it and send it. The **Tests** tab shows whether its checks passed.
- **A folder or everything:** Choose **Run** from its menu.

Run each folder from top to bottom. Later requests use what earlier ones saved, such as a login token or a new order's id.

Requests change `database.json`. Run `npm run load-db` to reset it.

## What to look at

| Bruno feature | Example |
| --- | --- |
| Checks without code (**Assert** tab) | Get one menu item |
| Saving a value for later requests | Create a menu item, then Update a menu item |
| Staying logged in | Any "Log in" request, and the collection's **Headers** |
| A script that runs before the request | Register |
| Checking that a request is refused | Everything in "5 Permissions" |

## Adding a check

In the **Assert** tab, click **Add Assertion** and save. For example, `res.body[0].name` `isString`.
