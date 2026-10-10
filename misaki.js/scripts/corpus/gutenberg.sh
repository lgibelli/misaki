#!/bin/sh
# Public-domain books from Project Gutenberg, the tagger's training text (with scripts/corpus/fetch-fed.py's).
# sh scripts/corpus/gutenberg.sh corpus/gutenberg
mkdir -p "$1" && cd "$1" || exit 1
for id in 76 74 215 910 543 1156 541 284 805 64317 233 140 165 268 1661 1342 11 84 345 2701 1400 98 174 844 3825 35 36 219 236 863 1155 8164 55 62 78 45 514 158 2852 120 43 2814 160 1260 768 1952 2591 5200; do
  [ -s "$id.txt" ] || { curl -sfL -o "$id.txt" "https://www.gutenberg.org/cache/epub/$id/pg$id.txt"; sleep 1; }
done
