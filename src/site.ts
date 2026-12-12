export const REPO_URL = 'https://github.com/ildenteproibito/ludex'

export const HAS_REPO = REPO_URL.length > 0
export const ISSUES_URL = HAS_REPO ? `${REPO_URL}/issues` : ''
export const LICENSE_URL = HAS_REPO ? `${REPO_URL}/blob/main/LICENSE` : ''
export const CLONE_COMMAND = HAS_REPO ? `git clone ${REPO_URL}.git` : ''
export const REPO_LABEL = REPO_URL.replace(/^https?:\/\//, '')
