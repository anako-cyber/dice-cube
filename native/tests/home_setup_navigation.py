"""Use real setup navigation while retaining all legacy scenario checks."""
def setup_players(page):
    tab=page.locator('#setup-tab-players')
    if tab.count() and tab.get_attribute('aria-selected')!='true':
        tab.click()
    return page
