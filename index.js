// The list of rocks that players of MineBounds Map found, kept in a Cloudflare D1 database.
// GET /rocks gives all of them. POST /rocks adds some, DELETE /rocks removes some; both take the same JSON as GET
// gives: {"rocks":[{"gem":false,"x":1.5,"y":64,"z":-2.5}]}. It keeps nothing about who sent them.

const SAME = 1.5; // Rocks closer than this are the same one, as in the mod.
const MOST = 200;

const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function valid(rock) {
	return rock !== null && typeof rock === "object" && typeof rock.gem === "boolean"
		&& [rock.x, rock.y, rock.z].every(Number.isFinite)
		&& Math.abs(rock.x) < 100000 && Math.abs(rock.z) < 100000 && Math.abs(rock.y) < 3000;
}

export default {
	async fetch(request, env) {
		if (new URL(request.url).pathname !== "/rocks") {
			return json({ about: "MineBounds Map rock list. The rocks are at /rocks." });
		}

		await env.DB.prepare("CREATE TABLE IF NOT EXISTS rocks (gem INTEGER NOT NULL, x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL)").run();

		if (request.method === "POST" || request.method === "DELETE") {
			let rocks;

			try {
				rocks = JSON.parse(await request.text()).rocks;
			} catch {
				rocks = null;
			}

			if (!Array.isArray(rocks) || rocks.length > MOST || !rocks.every(valid)) {
				return json({ error: "Not a list of rocks" }, 400);
			}

			const near = "gem = ?1 AND abs(x - ?2) < " + SAME + " AND abs(y - ?3) < " + SAME + " AND abs(z - ?4) < " + SAME;
			const change = env.DB.prepare(request.method === "POST"
				? "INSERT INTO rocks SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM rocks WHERE " + near + ")"
				: "DELETE FROM rocks WHERE " + near);

			if (rocks.length > 0) {
				await env.DB.batch(rocks.map(rock => change.bind(rock.gem ? 1 : 0, rock.x, rock.y, rock.z)));
			}
		} else if (request.method !== "GET") {
			return json({ error: "Use GET, POST or DELETE" }, 405);
		}

		const { results } = await env.DB.prepare("SELECT gem, x, y, z FROM rocks").all();
		return json({ rocks: results.map(rock => ({ ...rock, gem: rock.gem === 1 })) });
	},
};
