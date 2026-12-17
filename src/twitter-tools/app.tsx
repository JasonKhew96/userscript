import { getPanel } from "@violentmonkey/ui"
import VM from "@violentmonkey/dom"
import { render } from "solid-js/web"
import { createSignal, For } from "solid-js"
import styles, { stylesheet } from "./style.module.css"
import globalCss from "./style.css"
import { BiMap } from "../common/bimap"
import toastifyCss from "toastify-js/src/toastify.css"
import Toastify from "toastify-js"

GM_addStyle(globalCss)
GM_addStyle(toastifyCss)

// global variable

let g_screen_names = BiMap.fromJSON<string, string>(
  GM_getValue("screen_names", []),
)

let g_lists = GM_getValue<XLists>("lists", {})
let g_member_lists = GM_getValue<XMemberLists>("member_lists", {})

GM_addValueChangeListener(
  "screen_names",
  (_name, _oldValue, newValue: string) => {
    g_screen_names = BiMap.fromJSON<string, string>(newValue)
  },
)

GM_addValueChangeListener("lists", (_name, _oldValue, newValue: XLists) => {
  g_lists = newValue
  loadMemberLists()
})

GM_addValueChangeListener(
  "member_lists",
  (_name, _oldValue, newValue: XMemberLists) => {
    g_member_lists = newValue
    loadMemberLists()
  },
)

// logging

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const log = (...args: any[]) => {
  console.debug("twitter-tools:", ...args)
}

// toast

const showToast = (text: string) => {
  Toastify({
    text: text,
  }).showToast()
}

let g_current_user_id: string = ""
const [currentUserLists, setCurrentUserLists] = createSignal<any[]>([])

// screen name

const screenNameAddReplace = async (xScreenName: XScreenName) => {
  await GM_lock("lock_screen_name", () => {
    for (const [user_id, screen_name] of Object.entries(xScreenName)) {
      const old_screen_name = g_screen_names.getByKey(user_id)
      if (old_screen_name === undefined || old_screen_name != screen_name) {
        g_screen_names.set(user_id, screen_name)
        showToast(`added ${screen_name}`)
      }
    }
    GM_setValue("screen_names", g_screen_names.toJSON())
  })
}

// lists

const listAdd = async (ls: XLists) => {
  await GM_lock("lock_lists", () => {
    for (const [k, v] of Object.entries(ls)) {
      if (!(k in g_lists)) {
        g_lists[k] = v
        showToast(`added ${v}`)
      }
    }
    GM_setValue("lists", g_lists)
  })
}

const listDelete = async (list_id: string) => {
  await GM_lock("lock_lists", () => {
    delete g_lists[list_id]
  })
  await GM_lock("lock_member_lists", () => {
    for (const [k, v] of Object.entries(g_member_lists)) {
      for (const id of v) {
        if (id == list_id) {
          const deleteIndex = v.indexOf(id)
          if (deleteIndex > -1) {
            g_member_lists[k].splice(deleteIndex, 1)
            showToast(`deleted ${v}`)
          }
        }
      }
    }
  })
}

// member lists

const listMemberAdd = async (list_id: string, user_ids: string[]) => {
  await GM_lock("lock_member_lists", () => {
    for (const user_id of user_ids) {
      if (!g_member_lists[user_id]) g_member_lists[user_id] = []
      if (!g_member_lists[user_id].includes(list_id)) {
        g_member_lists[user_id].push(list_id)
        showToast(
          `added ${g_screen_names.getByKey(user_id)} ${g_lists[list_id]}`,
        )
      }
    }
    GM_setValue("member_lists", g_member_lists)
  })
}

const memberListAdd = async (user_id: string, ...list_ids: string[]) => {
  await GM_lock("lock_member_lists", () => {
    if (!g_member_lists[user_id]) g_member_lists[user_id] = []
    for (const list_id of list_ids) {
      if (!g_member_lists[user_id].includes(list_id)) {
        g_member_lists[user_id].push(list_id)
        showToast(
          `added ${g_screen_names.getByKey(user_id)} ${g_lists[list_id]}`,
        )
      }
    }
    GM_setValue("member_lists", g_member_lists)
  })
}

const memberListRemove = async (user_id: string, ...list_ids: string[]) => {
  await GM_lock("lock_member_lists", () => {
    for (const list_id of list_ids) {
      const deleteIndex = g_member_lists[user_id].indexOf(list_id)
      if (deleteIndex > -1) {
        g_member_lists[user_id].splice(deleteIndex, 1)
        showToast(`deleted ${user_id} ${list_id}`)
      }
    }
    GM_setValue("member_lists", g_member_lists)
  })
}

const loadMemberLists = () => {
  const lists = g_member_lists[g_current_user_id] ?? []
  setCurrentUserLists(lists?.flatMap((l) => g_lists[l]))
  if (lists.length > 0) {
    panelMain.show()
  } else {
    panelMain.hide()
  }
}

const clearMemberLists = () => {
  g_current_user_id = ""
  setCurrentUserLists([])
  panelMain.hide()
}

// replace fetch

const backup_fetch = GMCompat.unsafeWindow.fetch

async function new_fetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await backup_fetch(input, init)
  if (typeof input !== "string") return response
  const url = URL.parse(input)
  if (!url?.pathname.startsWith("/graphql/")) return response

  const responseClone = response.clone()
  const obj = await responseClone.json().catch(() => responseClone.text())
  if (
    url?.pathname.endsWith("/HomeTimeline") ||
    url?.pathname.endsWith("/HomeLatestTimelineQuery")
  ) {
    const entries: any[] = obj?.data?.home?.home_timeline_urt?.instructions
      ?.find(
        (instruction: any) => instruction.__typename === "TimelineAddEntries",
      )
      ?.entries?.filter((entry: any) => entry.entry_id.startsWith("tweet-"))
    const xScreenName: XScreenName = {}
    for (const entry of entries) {
      const processUserResult = (result?: any) => {
        if (result === undefined) return
        const user_id = result?.rest_id
        const screen_name = result?.core?.screen_name
        if (!user_id || !screen_name) {
          return
        }
        xScreenName[user_id] = screen_name
      }

      processUserResult(
        entry?.content?.itemContent?.tweet_results?.result?.core?.user_results
          ?.result,
      )
      processUserResult(
        entry?.content?.itemContent?.tweet_results?.result?.legacy
          ?.retweeted_status_results?.result?.core?.user_results?.result,
      )
      processUserResult(
        entry?.content?.itemContent?.tweet_results?.result?.legacy
          ?.retweeted_status_results?.result?.quoted_tweet_results?.result?.core
          ?.user_results?.result,
      )
      processUserResult(
        entry?.content?.itemContent?.tweet_results?.result?.legacy
          ?.retweeted_status_results?.result?.quoted_tweet_results?.result
          ?.quoted_tweet_results?.result?.core?.user_results?.result,
      )
      processUserResult(
        entry?.content?.itemContent?.tweet_results?.result?.media_entities2
          ?.source_user_results?.result,
      )
    }
    await screenNameAddReplace(xScreenName)
  }
  if (url?.pathname.endsWith("/UserByScreenName")) {
    const result = obj?.data?.user_result_by_screen_name?.result
    const rest_id = result?.rest_id
    const core = result?.core
    if (!core || !rest_id) return response
    const screen_name = core?.screen_name
    if (!screen_name) return response
    await screenNameAddReplace({ [rest_id]: screen_name })
  }
  if (url.pathname.endsWith("/listAddMemberSlotQuery")) {
    const variables = url.searchParams.get("variables")
    if (!variables) return response
    const userId = JSON.parse(variables)?.userId
    if (!userId) return response
    const items: any[] =
      obj?.data?.user_result_by_rest_id?.result?.ownerships_slice?.items
    if (!items) return response
    const newItems = items.filter((item) => item?.list?.is_member)
    for (const item of newItems) {
      const list = item?.list
      if (!list) continue
      const list_id = list?.rest_id
      const name = list?.name
      if (!list_id || !name) continue
      if (!(list_id in g_lists)) {
        await listAdd({ [list_id]: name })
      }
      await memberListAdd(userId, list_id)
    }
  }
  if (url.pathname.endsWith("/ListCreate")) {
    const list = obj?.data?.list_create_v2
    const list_id = list?.rest_id
    const name = list?.name
    await listAdd({ [list_id]: name })
  }
  if (url.pathname.endsWith("/listEditSlotDeleteMutation")) {
    const body = init?.body
    if (!body || typeof body !== "string") return response
    const list_id = JSON.parse(body)?.variables?.listId
    await listDelete(list_id)
  }
  if (url.pathname.endsWith("/ListMemberAdd")) {
    if (!response.ok) return response
    if (!init?.body || typeof init?.body !== "string") return response
    const body = JSON.parse(init?.body)
    const list_id = body?.variables?.listId
    const userId = body?.variables?.userId
    if (!list_id || !userId) return response
    await memberListAdd(userId, list_id)
    loadMemberLists()
  }
  if (
    url.pathname.endsWith("/ListRemoveMember") ||
    url.pathname.endsWith("/setListMembershipRemoveMutation")
  ) {
    if (!response.ok) return response
    if (!init?.body || typeof init?.body !== "string") return response
    const body = JSON.parse(init?.body)
    const list_id = body?.variables?.listId
    const userId = body?.variables?.userId
    if (!list_id || !userId) return response
    await memberListRemove(userId, list_id)
    loadMemberLists()
  }
  if (url.pathname.endsWith("/listMembersQuery")) {
    const variables = url.searchParams.get("variables")
    if (!variables) return response
    const list_id = JSON.parse(variables)?.listId
    if (!list_id) return response
    const instructions: any[] =
      obj?.data?.list_by_rest_id_v2?.members_timeline?.timeline?.instructions
    if (!instructions) return response
    const entries: any[] = instructions?.find(
      (instruction) => instruction?.__typename == "TimelineAddEntries",
    )?.entries
    if (!entries) return response
    const userEntries = entries?.filter((entry) =>
      entry?.entry_id?.startsWith("user-"),
    )
    const screenNames: XScreenName = {}
    for (const entry of userEntries) {
      const user_results = entry?.content?.content?.user_results
      const user_id = user_results?.rest_id
      const screen_name = user_results?.result?.core?.screen_name
      screenNames[user_id] = screen_name
    }
    await screenNameAddReplace(screenNames)
    await listMemberAdd(
      list_id,
      Object.entries(screenNames).map(([user_id]) => user_id),
    )
  }
  if (url.pathname.endsWith("/listsManagementQuery")) {
    const instructions: any[] =
      obj?.data?.viewer_v2?.list_management_timeline?.timeline?.instructions
    if (!instructions) return response
    const timelineAddEntriesItems = instructions
      .find((instruction) => instruction?.__typename == "TimelineAddEntries")
      ?.entries?.find(
        (entry: any) => entry?.entry_id == "owned-subscribed-list-module-0",
      )?.content?.items
    const timelineAddToModuleItems = instructions
      .filter(
        (instruction) =>
          instruction?.__typename == "TimelineAddToModule" ||
          instruction?.module_entry_id == "owned-subscribed-list-module-0",
      )
      ?.at(0)?.module_items
    const items: any[] = [
      ...timelineAddEntriesItems,
      ...timelineAddToModuleItems,
    ].filter((i) => i != undefined)
    if (!items) return response
    const lists = items?.flatMap((item) => item?.item?.content?.list)
    const newXlists: XLists = Object.fromEntries(
      lists.map((l) => [l?.rest_id, l?.name]),
    )
    await listAdd(newXlists)
  }

  return response
}
unsafeWindow.fetch = GMCompat.export(new_fetch)

// highlight text

const processSpan = (span: HTMLSpanElement) => {
  if (span.childElementCount > 0) return
  const regex =
    /(を描|総?作画?監督?|第?(2|２|二)原画?|原画|コンテ|演出|脚本|担当|美術|背景|制作|仕上|動画?検査?|手伝い|参加|カット|レイアウト|key animat(or|ion)|\bcuts?\b|\bgenga\b|\bnigen\b|\blo\b|sakkan|layouts?|storyboards?|animation direction|\bpart\b|episode director)/gi
  if (!regex.test(span.textContent)) return
  const el = document.createElement("span")
  el.classList.add("tools-highlight")
  el.innerText = "REPLACE"
  span.innerHTML = span.innerHTML.replaceAll(
    regex,
    el.outerHTML.replace("REPLACE", "$$&"),
  )
}

VM.observe(
  document.body,
  (mutations) => {
    for (const mutation of mutations) {
      const target = mutation.target
      for (const addedNode of mutation.addedNodes) {
        if (
          (target.nodeName == "SECTION" || target.nodeName == "UL") &&
          addedNode instanceof HTMLElement
        ) {
          const spans = addedNode.querySelectorAll(
            "span.max-w-full.text-\\[length\\:inherit\\].font-\\[weight\\:inherit\\].text-\\[color\\:inherit\\]:not(:has(*))",
          )
          for (const span of spans) {
            if (!(span instanceof HTMLSpanElement)) continue
            processSpan(span)
          }
        }
      }
    }
  },
  { characterData: true },
)

// init panel

function PanelMain() {
  return (
    <ul class={styles["list"]}>
      <For each={currentUserLists()}>{(id) => <li>{id}</li>}</For>
    </ul>
  )
}

const panelMain = getPanel({
  style: stylesheet,
})
Object.assign(panelMain.wrapper.style, {
  left: "8px",
  bottom: "8px",
})
Object.assign(panelMain.body.style, {
  borderRadius: "8px",
  padding: "4px",
})
render(PanelMain, panelMain.body)

// copy link

const origWriteText = navigator.clipboard?.writeText?.bind(navigator.clipboard)
if (origWriteText) {
  navigator.clipboard.writeText = async (text) => {
    if (!text) return origWriteText(text)
    if (!URL.canParse(text)) return origWriteText(text)
    const url = URL.parse(text)
    if (!url) return origWriteText(text)
    if (url.hostname != "x.com") return origWriteText(text)
    url.search = ""
    return origWriteText(url.toString())
  }
}

// watch url

const checkUrl = (newUrl: string) => {
  const url = URL.parse(newUrl)
  const matches = url?.pathname.match(/^\/(\w+)/)
  if (!matches) {
    clearMemberLists()
    return
  }
  const rest_id = g_screen_names.getByValue(matches[1])
  if (!rest_id) {
    clearMemberLists()
    return
  }
  g_current_user_id = rest_id
  loadMemberLists()
}

let lastUrl: string
const onUrlChange = (newUrl: string) => {
  if (newUrl === lastUrl) return
  lastUrl = newUrl
  checkUrl(newUrl)
}
if ("navigation" in window) {
  window.navigation.addEventListener("navigatesuccess", () => {
    onUrlChange(location.href)
  })
}
checkUrl(window.location.href)
