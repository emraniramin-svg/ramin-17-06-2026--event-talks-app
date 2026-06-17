from flask import Flask, jsonify, request, render_template
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import time
import os

app = Flask(__name__)

# Simple in-memory cache to avoid hammering the GCP feed
feed_cache = {
    "data": None,
    "last_fetched": 0
}
CACHE_DURATION = 300  # 5 minutes

def parse_feed_xml(xml_content):
    root = ET.fromstring(xml_content)
    ns = {'ns': 'http://www.w3.org/2005/Atom'}
    
    parsed_entries = []
    for entry in root.findall('ns:entry', ns):
        title = entry.find('ns:title', ns).text  # e.g., "June 15, 2026"
        id_val = entry.find('ns:id', ns).text
        updated = entry.find('ns:updated', ns).text
        
        link_elem = entry.find('ns:link', ns)
        link = link_elem.attrib.get('href') if link_elem is not None else ""
        
        content_elem = entry.find('ns:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        items = []
        if content_html:
            soup = BeautifulSoup(content_html, 'html.parser')
            current_type = "General"
            current_html_parts = []
            
            def add_current_item(item_type, html_parts):
                if not html_parts:
                    return
                html_str = "".join(str(p) for p in html_parts).strip()
                if not html_str:
                    return
                # Extract clean plain text for drafting tweets
                text_soup = BeautifulSoup(html_str, 'html.parser')
                text_content = text_soup.get_text().strip()
                text_content = " ".join(text_content.split())
                
                items.append({
                    "type": item_type,
                    "html": html_str,
                    "text": text_content
                })
            
            # Group content by h3 elements (e.g. Announcement, Feature, Issue, Deprecation)
            for child in soup.contents:
                if child.name == 'h3':
                    add_current_item(current_type, current_html_parts)
                    current_type = child.get_text().strip()
                    current_html_parts = []
                else:
                    current_html_parts.append(child)
            
            add_current_item(current_type, current_html_parts)
        else:
            items.append({
                "type": "General",
                "html": "<p>No content details available.</p>",
                "text": "No content details available."
            })
            
        parsed_entries.append({
            "title": title,
            "id": id_val,
            "updated": updated,
            "link": link,
            "items": items
        })
    return parsed_entries

def get_feed_data(force_refresh=False):
    now = time.time()
    if not force_refresh and feed_cache["data"] and (now - feed_cache["last_fetched"] < CACHE_DURATION):
        return feed_cache["data"]

    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    response = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
    response.raise_for_status()
    
    parsed_data = parse_feed_xml(response.content)
    feed_cache["data"] = parsed_data
    feed_cache["last_fetched"] = now
    return parsed_data

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        data = get_feed_data(force_refresh=force_refresh)
        return jsonify({
            "status": "success",
            "data": data,
            "cached": not force_refresh and (time.time() - feed_cache["last_fetched"] > 0)
        })
    except Exception as e:
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

if __name__ == '__main__':
    # Flask app listens on port 5000 by default
    app.run(debug=True, host='127.0.0.1', port=5000)
