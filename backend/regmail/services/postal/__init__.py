"""Postal directory, address-to-delivery-office resolution, verified-network routing and office handling.

* ``directory``  - loads the sourced office directory (tools/import_postal_directory.py) into MongoDB.
* ``names``      - matching keys for English, Sinhala and Tamil office/locality names.
* ``resolver``   - recipient address -> final delivery office (candidates, conflicts, never a silent guess).
* ``network``    - directed graph of verified transfer connections + routing rules -> reproducible route.
* ``handling``   - per-office handling visits/references, receipt, dispatch, reroute, custody.
"""
